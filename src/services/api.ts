import {
  AnonymizedPatternPreview,
  CashfreeConfigStatus,
  CashfreeCreateOrderResponse,
  CashfreeServerTransaction,
  CashfreeVerifyOrderResponse,
  CommunityAwarenessReport,
  CsvReportParseResponse,
  CybersecurityAdminAuthStatus,
  CybersecurityCaseRecord,
  CybersecurityCaseStatus,
  CybersecuritySeverityLevel,
  DirectUpiIntentSession,
  DirectUpiIntentStatus,
  DualCsvCaseDraftSummary,
  GmailScanMessageInput,
  HelpCenterComplaint,
  HelpCenterReview,
  HelpCenterReviewSummary,
  HelpCenterSessionInfo,
  HelpCenterSupportRequest,
  IncidentRecord,
  IntegrationSourceId,
  MobileHandoffSession,
  MobileHandoffStatus,
  PaymentLifecycleStatus,
  PaymentMethodType,
  PaymentRecord,
  ProtectionDashboardState,
  ProtectionMasterStatus,
  ProtectionNotificationItem,
  RealTimeThreatEvent,
  RiskLevel,
  ScamAnalysisResult,
  ScamClassification,
  ScreenshotAnalysisResult,
  SecurePayRiskVerdict,
  UpiPaymentRiskAnalysis,
  VideoAvailabilityStatus,
  VideoLibraryProgressSummary,
  VideoSearchResponse,
  VideoUserProgressRecord,
} from '../types';
import { getStoredAppLanguage } from '../i18n/types';

async function parseJsonApiResponse(
  res: Response,
  serviceLabel: string
): Promise<any> {
  const lang = getStoredAppLanguage();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (
    !contentType.includes('application/json') &&
    (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<'))
  ) {
    throw new Error(
      lang === 'kn'
        ? `${serviceLabel} JSON ಬದಲಿಗೆ HTML ಪ್ರತಿಕ್ರಿಯೆ ಪಡೆದಿದೆ (HTTP ${res.status}). FinShield ಬ್ಯಾಕೆಂಡ್ ಸರ್ವರ್ ಚಾಲನೆಯಲ್ಲಿದೆ ಎಂದು ಖಚಿತಪಡಿಸಿ.`
        : lang === 'hi'
          ? `${serviceLabel} को JSON के बजाय HTML प्राप्त हुआ (HTTP ${res.status})। सुनिश्चित करें कि FinShield बैकएंड सर्वर चल रहा है।`
          : `${serviceLabel} received HTML instead of JSON (HTTP ${res.status}). Ensure the FinShield backend server is running.`
    );
  }

  let data: any = null;
  if (trimmed) {
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new Error(
        lang === 'kn'
          ? `${serviceLabel} ಅಮಾನ್ಯ JSON ಹಿಂತಿರುಗಿಸಿದೆ (HTTP ${res.status}). ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.`
          : lang === 'hi'
            ? `${serviceLabel} ने अमान्य JSON लौटाया (HTTP ${res.status})। कृपया पुनः प्रयास करें।`
            : `${serviceLabel} returned malformed JSON (HTTP ${res.status}). Please retry.`
      );
    }
  }

  if (!res.ok) {
    throw new Error(
      data?.error ||
        (lang === 'kn'
          ? `${serviceLabel} ವಿಫಲವಾಗಿದೆ (HTTP ${res.status}).`
          : lang === 'hi'
            ? `${serviceLabel} विफल रहा (HTTP ${res.status})।`
            : `${serviceLabel} failed (HTTP ${res.status}).`)
    );
  }

  if (!data || typeof data !== 'object') {
    throw new Error(
      lang === 'kn'
        ? `${serviceLabel} ಖಾಲಿ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಹಿಂತಿರುಗಿಸಿದೆ (HTTP ${res.status}).`
        : lang === 'hi'
          ? `${serviceLabel} ने खाली प्रतिक्रिया लौटाई (HTTP ${res.status})।`
          : `${serviceLabel} returned an empty JSON payload (HTTP ${res.status}).`
    );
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
  const lang = getStoredAppLanguage();
  const res = await fetch('/api/gemini/analyze-scam', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-FinShield-Language': lang,
    },
    body: JSON.stringify({
      messageText,
      contextType,
      language: lang,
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
  const lang = getStoredAppLanguage();
  const res = await fetch('/api/gemini/copilot-chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-FinShield-Language': lang,
    },
    body: JSON.stringify({ messages, incidentContext, language: lang }),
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
  const lang = getStoredAppLanguage();
  const res = await fetch('/api/gemini/analyze-screenshot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-FinShield-Language': lang,
    },
    body: JSON.stringify({
      imageBase64,
      mimeType,
      language: lang,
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
  const lang = getStoredAppLanguage();
  const res = await fetch('/api/gemini/transcribe-audio', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-FinShield-Language': lang,
    },
    body: JSON.stringify({ audioBase64, mimeType, language: lang }),
  });

  const data = await parseJsonApiResponse(
    res,
    lang === 'kn' ? 'ಆಡಿಯೋ ಲಿಪ್ಯಂತರ' : lang === 'hi' ? 'ऑडियो ट्रांसक्रिप्शन' : 'Audio transcription'
  );

  if (typeof data?.transcript !== 'string' || !data.transcript.trim()) {
    throw new Error(
      lang === 'kn'
        ? 'ಲಿಪ್ಯಂತರ ಸೇವೆ ಖಾಲಿ ಪಠ್ಯವನ್ನು ಹಿಂತಿರುಗಿಸಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
        : lang === 'hi'
          ? 'ट्रांसक्रिप्शन सेवा ने खाली टेक्स्ट लौटाया। कृपया पुनः प्रयास करें।'
          : 'Transcription service returned empty text. Please try recording again.'
    );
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
  const lang = getStoredAppLanguage();
  const res = await fetch('/api/gemini/analyze-upi-payment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-FinShield-Language': lang,
    },
    body: JSON.stringify({ ...payload, language: lang }),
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
      webhookSecretConfigured: Boolean(data?.webhookSecretConfigured),
    };
  } catch {
    return {
      configured: false,
      environment: 'sandbox',
      missingVars: ['CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY'],
      webhookSecretConfigured: false,
    };
  }
}

export async function fetchCashfreeTransactions(): Promise<CashfreeServerTransaction[]> {
  try {
    await ensureHelpCenterSession();
    const res = await fetch('/api/cashfree/transactions', {
      credentials: 'include',
      headers: buildHelpCenterHeaders(false),
    });
    const data = await parseJsonApiResponse(res, 'Cashfree transactions');
    return Array.isArray(data?.transactions) ? data.transactions : [];
  } catch {
    return [];
  }
}

export async function createCashfreeOrder(payload: {
  paymentRecordId?: string;
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  verdict: SecurePayRiskVerdict;
  riskScore?: number;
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
  await ensureHelpCenterSession();
  const res = await fetch('/api/cashfree/create-order', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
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
  await ensureHelpCenterSession();
  const res = await fetch(`/api/cashfree/verify-order/${encodeURIComponent(orderId.trim())}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });

  const data = await parseJsonApiResponse(res, 'Cashfree payment verification');
  return data as CashfreeVerifyOrderResponse;
}

// =============================================================================
// SQLite-Persisted Payment Records API (/api/payments)
// =============================================================================
export async function fetchPaymentRecords(query?: string): Promise<PaymentRecord[]> {
  await ensureHelpCenterSession();
  const qs = query && query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const res = await fetch(`/api/payments${qs}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Payment records fetch');
  return Array.isArray(data?.payments) ? (data.payments as PaymentRecord[]) : [];
}

export async function fetchPaymentRecordById(id: string): Promise<PaymentRecord> {
  await ensureHelpCenterSession();
  const res = await fetch(`/api/payments/${encodeURIComponent(id.trim())}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Payment status check');
  if (!data?.payment?.id) {
    throw new Error('Server did not return payment status details.');
  }
  return data.payment as PaymentRecord;
}

export async function createOrUpdatePaymentRecord(payload: {
  paymentRecordId?: string;
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  paymentNote?: string;
  transactionRef?: string;
  paymentMethod: PaymentMethodType;
  paymentStatus: Exclude<PaymentLifecycleStatus, 'Successful'>;
  riskScore?: number;
  riskClassification?: SecurePayRiskVerdict;
  utrRef?: string;
  statusMessage?: string;
  localDatabaseMatch?: {
    matched: boolean;
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  };
}): Promise<PaymentRecord> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/payments', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Save payment record');
  if (!data?.payment?.id) {
    throw new Error('Server did not confirm the saved payment record.');
  }
  return data.payment as PaymentRecord;
}

export async function updatePaymentRecordStatus(
  id: string,
  payload: {
    paymentStatus: Exclude<PaymentLifecycleStatus, 'Successful'>;
    paymentMethod?: PaymentMethodType;
    utrRef?: string;
    statusMessage?: string;
  }
): Promise<PaymentRecord> {
  await ensureHelpCenterSession();
  const res = await fetch(`/api/payments/${encodeURIComponent(id.trim())}/status`, {
    method: 'PATCH',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Update payment record status');
  if (!data?.payment?.id) {
    throw new Error('Server did not return updated payment record.');
  }
  return data.payment as PaymentRecord;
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
  await ensureHelpCenterSession();
  const res = await fetch('/api/secure-pay/handoff', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Mobile handoff session');
  return data.session as MobileHandoffSession;
}

export async function getMobileHandoffSession(
  handoffId: string
): Promise<MobileHandoffSession> {
  await ensureHelpCenterSession();
  const res = await fetch(
    `/api/secure-pay/handoff/${encodeURIComponent(handoffId.trim())}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: buildHelpCenterHeaders(false),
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
  const lang = getStoredAppLanguage();
  const res = await fetch(
    `/api/secure-pay/handoff/${encodeURIComponent(handoffId.trim())}/claim`,
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-FinShield-Language': lang,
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
  const lang = getStoredAppLanguage();
  const res = await fetch(
    `/api/secure-pay/handoff/${encodeURIComponent(handoffId.trim())}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-FinShield-Language': lang,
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
  await ensureHelpCenterSession();
  const res = await fetch('/api/secure-pay/intents', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Direct UPI intent session');
  return data.intent as DirectUpiIntentSession;
}

export async function getDirectUpiIntentSession(
  intentId: string
): Promise<DirectUpiIntentSession> {
  await ensureHelpCenterSession();
  const res = await fetch(
    `/api/secure-pay/intents/${encodeURIComponent(intentId.trim())}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: buildHelpCenterHeaders(false),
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
  await ensureHelpCenterSession();
  const res = await fetch(
    `/api/secure-pay/intents/${encodeURIComponent(intentId.trim())}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: buildHelpCenterHeaders(true),
      body: JSON.stringify(payload),
    }
  );
  const data = await parseJsonApiResponse(res, 'Direct UPI intent update');
  return data.intent as DirectUpiIntentSession;
}

// =============================================================================
// Help Center & Shared Session API (Complaints, Reviews, Support Requests & Payments)
// =============================================================================
const SESSION_STORAGE_KEY = 'finshield_session_token_v1';

function readStoredSessionToken(): string | null {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage.getItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeStoredSessionToken(token: string | null): void {
  helpCenterMemoryToken = token;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (token) {
        sessionStorage.setItem(SESSION_STORAGE_KEY, token);
      } else {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

let helpCenterMemoryToken: string | null = readStoredSessionToken();
let inflightSessionPromise: Promise<HelpCenterSessionInfo> | null = null;
let lastSyncedSupabaseToken: string | null = null;
let lastSyncedBackendSession: HelpCenterSessionInfo | null = null;
let inflightSupabaseSyncPromise: Promise<HelpCenterSessionInfo> | null = null;

function buildHelpCenterHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'FinShield-UI',
    'X-FinShield-Language': getStoredAppLanguage(),
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (helpCenterMemoryToken) {
    headers.Authorization = `Bearer ${helpCenterMemoryToken}`;
  }
  return headers;
}

export async function ensureHelpCenterSession(): Promise<HelpCenterSessionInfo> {
  if (inflightSessionPromise) {
    return inflightSessionPromise;
  }
  inflightSessionPromise = (async () => {
    const res = await fetch('/api/help-center/session', {
      method: 'GET',
      credentials: 'include',
      headers: buildHelpCenterHeaders(false),
    });
    const data = await parseJsonApiResponse(res, 'FinShield session');
    if (typeof data?.sessionToken === 'string' && data.sessionToken) {
      writeStoredSessionToken(data.sessionToken);
    }
    return data.session as HelpCenterSessionInfo;
  })().finally(() => {
    inflightSessionPromise = null;
  });
  return inflightSessionPromise;
}

export const ensureFinShieldSession = ensureHelpCenterSession;

export async function syncSupabaseSessionWithBackend(
  accessToken: string,
  force = false
): Promise<HelpCenterSessionInfo> {
  const cleanToken = accessToken.trim();
  if (!cleanToken) {
    throw new Error('Missing Supabase access token.');
  }

  if (
    !force &&
    lastSyncedSupabaseToken === cleanToken &&
    lastSyncedBackendSession?.isAuthenticated &&
    helpCenterMemoryToken
  ) {
    return lastSyncedBackendSession;
  }

  if (inflightSupabaseSyncPromise && !force) {
    return inflightSupabaseSyncPromise;
  }

  inflightSupabaseSyncPromise = (async () => {
    const res = await fetch('/api/help-center/auth/supabase-exchange', {
      method: 'POST',
      credentials: 'include',
      headers: buildHelpCenterHeaders(true),
      body: JSON.stringify({ accessToken: cleanToken }),
    });
    const data = await parseJsonApiResponse(res, 'FinShield backend session sync');
    if (typeof data?.sessionToken === 'string' && data.sessionToken) {
      writeStoredSessionToken(data.sessionToken);
    }
    const session = data.session as HelpCenterSessionInfo;
    if (session?.isAuthenticated) {
      lastSyncedSupabaseToken = cleanToken;
      lastSyncedBackendSession = session;
    }
    return session;
  })().finally(() => {
    inflightSupabaseSyncPromise = null;
  });

  return inflightSupabaseSyncPromise;
}

export async function registerHelpCenterAccount(payload: {
  email: string;
  password: string;
  displayName?: string;
  recoveryPhrase?: string;
}): Promise<HelpCenterSessionInfo> {
  const res = await fetch('/api/help-center/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'FinShield registration');
  if (typeof data?.sessionToken === 'string' && data.sessionToken) {
    writeStoredSessionToken(data.sessionToken);
  }
  return data.session as HelpCenterSessionInfo;
}

export async function requestPasswordReset(email: string): Promise<{
  ok: boolean;
  mode: string;
  message: string;
}> {
  const res = await fetch('/api/help-center/auth/forgot-password', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ email }),
  });
  return parseJsonApiResponse(res, 'Password reset request');
}

export async function completePasswordReset(payload: {
  email: string;
  recoveryPhrase: string;
  newPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/help-center/auth/reset-password', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  return parseJsonApiResponse(res, 'Password reset');
}

export async function loginHelpCenterAccount(payload: {
  email: string;
  password: string;
}): Promise<HelpCenterSessionInfo> {
  const res = await fetch('/api/help-center/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Help Center sign-in');
  if (typeof data?.sessionToken === 'string' && data.sessionToken) {
    writeStoredSessionToken(data.sessionToken);
  }
  return data.session as HelpCenterSessionInfo;
}

export async function logoutHelpCenterAccount(): Promise<HelpCenterSessionInfo> {
  lastSyncedSupabaseToken = null;
  lastSyncedBackendSession = null;
  const res = await fetch('/api/help-center/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
  });
  const data = await parseJsonApiResponse(res, 'Help Center sign-out');
  writeStoredSessionToken(typeof data?.sessionToken === 'string' ? data.sessionToken : null);
  return data.session as HelpCenterSessionInfo;
}

export async function fetchMyComplaints(): Promise<HelpCenterComplaint[]> {
  const res = await fetch('/api/help-center/complaints', {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Complaints fetch');
  return Array.isArray(data?.complaints) ? data.complaints : [];
}

export async function submitComplaint(payload: {
  title: string;
  category: string;
  description: string;
  attachment?: {
    name: string;
    mimeType: string;
    dataBase64: string;
  } | null;
}): Promise<HelpCenterComplaint> {
  const res = await fetch('/api/help-center/complaints', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Complaint submission');
  if (!data?.complaint?.id || !data?.complaint?.referenceId) {
    throw new Error('Server did not confirm the saved complaint record.');
  }
  return data.complaint as HelpCenterComplaint;
}

export async function fetchPublicReviews(): Promise<{
  reviews: HelpCenterReview[];
  summary: HelpCenterReviewSummary;
}> {
  const res = await fetch('/api/help-center/reviews', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonApiResponse(res, 'Reviews fetch');
  return {
    reviews: Array.isArray(data?.reviews) ? data.reviews : [],
    summary: data?.summary || { totalCount: 0, averageRating: null },
  };
}

export async function submitReview(payload: {
  rating: number;
  reviewText: string;
  suggestions?: string;
  authorLabel?: string;
}): Promise<HelpCenterReview> {
  const res = await fetch('/api/help-center/reviews', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Review submission');
  if (!data?.review?.id) {
    throw new Error('Server did not confirm the saved review.');
  }
  return data.review as HelpCenterReview;
}

export async function fetchMySupportRequests(): Promise<HelpCenterSupportRequest[]> {
  const res = await fetch('/api/help-center/support-requests', {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Support requests fetch');
  return Array.isArray(data?.supportRequests) ? data.supportRequests : [];
}

export async function submitSupportRequest(payload: {
  category: string;
  subject: string;
  description: string;
  contactEmail?: string;
}): Promise<HelpCenterSupportRequest> {
  const res = await fetch('/api/help-center/support-requests', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Support request submission');
  if (!data?.supportRequest?.id || !data?.supportRequest?.ticketId) {
    throw new Error('Server did not confirm the saved support request.');
  }
  return data.supportRequest as HelpCenterSupportRequest;
}

// =============================================================================
// Scam Awareness Video Library API (/api/video-library)
// =============================================================================
export async function fetchVideoLibraryProgress(): Promise<{
  records: VideoUserProgressRecord[];
  summary: VideoLibraryProgressSummary;
}> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/video-library/progress', {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Video library progress');
  return {
    records: Array.isArray(data?.records) ? (data.records as VideoUserProgressRecord[]) : [],
    summary: data?.summary as VideoLibraryProgressSummary,
  };
}

export async function markVideoWatched(
  videoId: string,
  watched = true
): Promise<{
  record: VideoUserProgressRecord;
  records: VideoUserProgressRecord[];
  summary: VideoLibraryProgressSummary;
}> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/video-library/watch', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ videoId, watched }),
  });
  const data = await parseJsonApiResponse(res, 'Update watch progress');
  return {
    record: data.record as VideoUserProgressRecord,
    records: Array.isArray(data?.records) ? (data.records as VideoUserProgressRecord[]) : [],
    summary: data.summary as VideoLibraryProgressSummary,
  };
}

export async function submitVideoQuiz(
  videoId: string,
  answers: number[]
): Promise<{
  score: number;
  total: number;
  passed: boolean;
  record: VideoUserProgressRecord;
  records: VideoUserProgressRecord[];
  summary: VideoLibraryProgressSummary;
}> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/video-library/quiz', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ videoId, answers }),
  });
  const data = await parseJsonApiResponse(res, 'Submit video quiz');
  return {
    score: Number(data.score),
    total: Number(data.total),
    passed: Boolean(data.passed),
    record: data.record as VideoUserProgressRecord,
    records: Array.isArray(data?.records) ? (data.records as VideoUserProgressRecord[]) : [],
    summary: data.summary as VideoLibraryProgressSummary,
  };
}

export async function checkVideoAvailability(
  youtubeId: string,
  fresh = false
): Promise<VideoAvailabilityStatus> {
  const qs = fresh ? '?fresh=1' : '';
  const res = await fetch(
    `/api/video-library/check/${encodeURIComponent(youtubeId.trim())}${qs}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );
  const data = await parseJsonApiResponse(res, 'Verify video availability');
  return data as VideoAvailabilityStatus;
}

export async function searchVideoLibrary(params: {
  q?: string;
  category?: string;
  language?: string;
}): Promise<VideoSearchResponse> {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.category && params.category !== 'All') qs.set('category', params.category);
  if (params.language && params.language !== 'All') qs.set('language', params.language);

  const res = await fetch(`/api/video-library/search?${qs.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonApiResponse(res, 'Search video library');
  return data as VideoSearchResponse;
}

// =============================================================================
// Cybercrime Incident Reporting & Anonymised Community Awareness API
// =============================================================================

export const CYBERCRIME_CSV_TEMPLATE_URL = '/api/cybercrime-reports/template';

export async function parseCybercrimeCsvFile(payload: {
  fileName: string;
  csvContent: string;
}): Promise<CsvReportParseResponse> {
  const res = await fetch('/api/cybercrime-reports/parse-csv', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Cybercrime CSV parser');
  return data as CsvReportParseResponse;
}

export async function previewCybercrimeAnonymization(payload: {
  incidentType: string;
  incidentDateTime?: string;
  suspectedAmount?: string;
  transactionRef?: string;
  suspectedContact?: string;
  description: string;
}): Promise<AnonymizedPatternPreview> {
  const res = await fetch('/api/cybercrime-reports/preview-anonymization', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Anonymization preview');
  return data.preview as AnonymizedPatternPreview;
}

export async function fetchCommunityAwarenessReports(params?: {
  category?: string;
  q?: string;
}): Promise<CommunityAwarenessReport[]> {
  const qs = new URLSearchParams();
  if (params?.category && params.category !== 'All') qs.set('category', params.category);
  if (params?.q?.trim()) qs.set('q', params.q.trim());

  const query = qs.toString();
  const res = await fetch(`/api/cybercrime-reports/awareness${query ? `?${query}` : ''}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonApiResponse(res, 'Community awareness feed');
  return Array.isArray(data?.reports) ? (data.reports as CommunityAwarenessReport[]) : [];
}

export async function publishCommunityAwarenessReport(payload: {
  incidentType: string;
  incidentDateTime?: string;
  suspectedAmount?: string;
  transactionRef?: string;
  suspectedContact?: string;
  description: string;
  consentToShareAnonymized: boolean;
}): Promise<{
  report: CommunityAwarenessReport;
  preview: AnonymizedPatternPreview;
}> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/cybercrime-reports/awareness', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Publish anonymised scam pattern');
  return {
    report: data.report as CommunityAwarenessReport,
    preview: data.preview as AnonymizedPatternPreview,
  };
}

// =============================================================================
// Real-Time Protection API (/api/protection)
// =============================================================================

export async function fetchProtectionState(): Promise<ProtectionDashboardState> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/protection/state', {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Real-Time Protection state');
  return data as ProtectionDashboardState;
}

export async function updateProtectionSettings(payload: {
  masterStatus?: ProtectionMasterStatus;
  smsEnabled?: boolean;
  gmailEnabled?: boolean;
  whatsappEnabled?: boolean;
  urlEnabled?: boolean;
  upiEnabled?: boolean;
}): Promise<ProtectionDashboardState> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/protection/status', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Update protection settings');
  return data as ProtectionDashboardState;
}

export async function generateCompanionPairingToken(
  integrationId: 'android' | 'chrome',
  consentGranted = true
): Promise<{
  pairingToken: string;
  tokenPrefix: string;
  integrationId: 'android' | 'chrome';
  state: ProtectionDashboardState;
}> {
  await ensureHelpCenterSession();
  const res = await fetch(
    `/api/protection/integrations/${encodeURIComponent(integrationId)}/pair`,
    {
      method: 'POST',
      credentials: 'include',
      headers: buildHelpCenterHeaders(true),
      body: JSON.stringify({ consentGranted }),
    }
  );
  const data = await parseJsonApiResponse(res, 'Generate companion pairing token');
  return {
    pairingToken: String(data.pairingToken),
    tokenPrefix: String(data.tokenPrefix),
    integrationId: data.integrationId,
    state: data.state as ProtectionDashboardState,
  };
}

export async function confirmGmailConnectedInProtection(
  emailAddress: string
): Promise<ProtectionDashboardState> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/protection/integrations/gmail/connect', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ emailAddress }),
  });
  const data = await parseJsonApiResponse(res, 'Connect Gmail monitor');
  return data as ProtectionDashboardState;
}

export async function syncBrowserNotificationPermissionInProtection(
  permission: 'granted' | 'denied' | 'default'
): Promise<ProtectionDashboardState> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/protection/integrations/browser_notifications/status', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ permission }),
  });
  const data = await parseJsonApiResponse(res, 'Sync browser notification consent');
  return data as ProtectionDashboardState;
}

export async function disconnectProtectionIntegration(
  integrationId: IntegrationSourceId
): Promise<ProtectionDashboardState> {
  await ensureHelpCenterSession();
  const res = await fetch(
    `/api/protection/integrations/${encodeURIComponent(integrationId)}/disconnect`,
    {
      method: 'POST',
      credentials: 'include',
      headers: buildHelpCenterHeaders(true),
      body: JSON.stringify({}),
    }
  );
  const data = await parseJsonApiResponse(res, 'Disconnect integration');
  return data as ProtectionDashboardState;
}

export async function scanGmailMessagesInProtection(
  messages: GmailScanMessageInput[]
): Promise<{
  scannedCount: number;
  newEvents: RealTimeThreatEvent[];
  newNotifications: ProtectionNotificationItem[];
  state: ProtectionDashboardState;
}> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/protection/scan-gmail', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ messages }),
  });
  const data = await parseJsonApiResponse(res, 'Scan Gmail inbox');
  return {
    scannedCount: Number(data.scannedCount || 0),
    newEvents: Array.isArray(data.newEvents) ? data.newEvents : [],
    newNotifications: Array.isArray(data.newNotifications) ? data.newNotifications : [],
    state: data.state as ProtectionDashboardState,
  };
}

export async function acknowledgeProtectionNotifications(
  notificationId?: string
): Promise<ProtectionDashboardState> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/protection/notifications/ack', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(notificationId ? { notificationId } : {}),
  });
  const data = await parseJsonApiResponse(res, 'Acknowledge protection notifications');
  return data as ProtectionDashboardState;
}

export interface CybercrimePortalSubmitResponse {
  submitted: boolean;
  configured: boolean;
  status: 'Ready for Official Submission' | 'Complaint Successfully Submitted';
  submissionReference?: string;
  submittedAt?: string;
  officialUrl?: string;
  message?: string;
  error?: string;
  incident: IncidentRecord;
}

export async function submitCybercrimeComplaintToPortal(payload: {
  title: string;
  summary: string;
  rawDataSnippet: string;
  riskLevel: RiskLevel;
  riskScore: number;
  suspectedAmount: number;
  detectedIndicators: string[];
  recommendedActions: string[];
  caseReport: DualCsvCaseDraftSummary;
}): Promise<CybercrimePortalSubmitResponse> {
  const res = await fetch('/api/cybercrime-portal/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const raw = await res.json().catch(() => ({}));
  if (!raw?.incident) {
    throw new Error(raw?.error || 'Unable to process cybercrime complaint submission.');
  }
  return raw as CybercrimePortalSubmitResponse;
}

// =============================================================================
// Cybersecurity Case Management System API (/api/cybersecurity-cases)
// =============================================================================

export async function submitCybersecurityCase(payload: {
  reporterName: string;
  reporterEmail: string;
  caseTitle: string;
  incidentType: string;
  description: string;
  severityLevel: CybersecuritySeverityLevel;
  evidenceNotes?: string;
  evidence?: {
    name: string;
    mimeType: string;
    dataBase64: string;
  } | null;
  idempotencyKey?: string;
}): Promise<{ caseRecord: CybersecurityCaseRecord; deduplicated?: boolean }> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/cybersecurity-cases', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Cybersecurity case submission');
  if (!data?.caseRecord?.id || !data?.caseRecord?.caseId) {
    throw new Error('Server did not confirm the saved cybersecurity case.');
  }
  return {
    caseRecord: data.caseRecord as CybersecurityCaseRecord,
    deduplicated: Boolean(data.deduplicated),
  };
}

export async function fetchMyCybersecurityCases(): Promise<CybersecurityCaseRecord[]> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/cybersecurity-cases/my', {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'My cybersecurity cases');
  return Array.isArray(data?.cases) ? (data.cases as CybersecurityCaseRecord[]) : [];
}

export async function fetchMyCybersecurityCaseDetail(
  idOrCaseId: string
): Promise<CybersecurityCaseRecord> {
  await ensureHelpCenterSession();
  const res = await fetch(`/api/cybersecurity-cases/my/${encodeURIComponent(idOrCaseId)}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Cybersecurity case details');
  if (!data?.caseRecord) {
    throw new Error('Cybersecurity case record could not be loaded.');
  }
  return data.caseRecord as CybersecurityCaseRecord;
}

export async function fetchCybersecurityAdminAuthStatus(): Promise<CybersecurityAdminAuthStatus> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/cybersecurity-cases/admin/auth-status', {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Admin access check');
  return {
    isAdmin: Boolean(data?.isAdmin),
    mode: data?.mode === 'env' || data?.mode === 'claimed' ? data.mode : 'unclaimed',
  };
}

export async function claimCybersecurityAdminAccess(passcode: string): Promise<{
  isAdmin: boolean;
  session: HelpCenterSessionInfo;
}> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/cybersecurity-cases/admin/claim', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ passcode }),
  });
  const data = await parseJsonApiResponse(res, 'Claim admin access');
  if (typeof data?.sessionToken === 'string' && data.sessionToken) {
    writeStoredSessionToken(data.sessionToken);
  }
  return {
    isAdmin: Boolean(data?.isAdmin),
    session: data.session as HelpCenterSessionInfo,
  };
}

export async function unlockCybersecurityAdminAccess(passcode: string): Promise<{
  isAdmin: boolean;
  session: HelpCenterSessionInfo;
}> {
  await ensureHelpCenterSession();
  const res = await fetch('/api/cybersecurity-cases/admin/unlock', {
    method: 'POST',
    credentials: 'include',
    headers: buildHelpCenterHeaders(true),
    body: JSON.stringify({ passcode }),
  });
  const data = await parseJsonApiResponse(res, 'Unlock admin dashboard');
  if (typeof data?.sessionToken === 'string' && data.sessionToken) {
    writeStoredSessionToken(data.sessionToken);
  }
  return {
    isAdmin: Boolean(data?.isAdmin),
    session: data.session as HelpCenterSessionInfo,
  };
}

export async function fetchAllCybersecurityCasesAdmin(params?: {
  status?: string;
  severity?: string;
  q?: string;
}): Promise<CybersecurityCaseRecord[]> {
  await ensureHelpCenterSession();
  const qs = new URLSearchParams();
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params?.severity && params.severity !== 'ALL') qs.set('severity', params.severity);
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  const query = qs.toString();

  const res = await fetch(`/api/cybersecurity-cases/admin/cases${query ? `?${query}` : ''}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHelpCenterHeaders(false),
  });
  const data = await parseJsonApiResponse(res, 'Admin cybersecurity cases');
  return Array.isArray(data?.cases) ? (data.cases as CybersecurityCaseRecord[]) : [];
}

export async function fetchCybersecurityCaseAdminDetail(
  idOrCaseId: string
): Promise<CybersecurityCaseRecord> {
  await ensureHelpCenterSession();
  const res = await fetch(
    `/api/cybersecurity-cases/admin/cases/${encodeURIComponent(idOrCaseId)}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: buildHelpCenterHeaders(false),
    }
  );
  const data = await parseJsonApiResponse(res, 'Admin case detail');
  if (!data?.caseRecord) {
    throw new Error('Case details could not be loaded.');
  }
  return data.caseRecord as CybersecurityCaseRecord;
}

export async function updateCybersecurityCaseAdmin(
  idOrCaseId: string,
  payload: {
    caseStatus: CybersecurityCaseStatus;
    assignedOfficer?: string;
    updateMessage?: string;
  }
): Promise<CybersecurityCaseRecord> {
  await ensureHelpCenterSession();
  const res = await fetch(
    `/api/cybersecurity-cases/admin/cases/${encodeURIComponent(idOrCaseId)}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: buildHelpCenterHeaders(true),
      body: JSON.stringify(payload),
    }
  );
  const data = await parseJsonApiResponse(res, 'Update cybersecurity case');
  if (!data?.caseRecord) {
    throw new Error('Server did not confirm the updated case.');
  }
  return data.caseRecord as CybersecurityCaseRecord;
}

