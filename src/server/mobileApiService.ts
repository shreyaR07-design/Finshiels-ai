import express, { Request, Response } from 'express';
import {
  IncidentRecord,
  IntegrationSourceId,
  ProtectionChannel,
  ProtectionNotificationItem,
  RealTimeThreatEvent,
  RiskLevel,
  ScamAnalysisResult,
  ScamIndicator,
  ThreatClassification,
  UpiWarningItem,
} from '../types';
import { scanUrlSafety } from '../services/urlEngine';
import {
  AndroidIncidentInput,
  AndroidSmsEngineInput,
  AuthenticatedAndroidDevice,
  authenticateAndroidDevice,
  createSlidingWindowRateLimiter,
  maskSenderIdentifier,
  redactSensitiveTextForStorage,
  rejectProhibitedMobileFields,
} from './androidCompanionService';
import {
  ensureUserProtectionRows,
  readSettings,
  recordProtectionEventAndAlert,
  sha256Hex,
} from './realTimeProtectionService';
import { db, verifySessionToken } from './sessionAuth';

export interface MobileTransactionEngineInput {
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  qrMode?: string;
  qrSource?: string;
}

export interface MobileTransactionEvalResult {
  upiId: string;
  effectiveVpa: string;
  inputType: 'vpa' | 'mobile';
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  riskScore: number;
  riskCategory: RiskLevel;
  verdict: 'Low Risk' | 'Suspicious' | 'High Risk';
  paymentBlocked: boolean;
  warnings: UpiWarningItem[];
  aiSummary: string;
  recommendedActions: string[];
  aiPowered: boolean;
  analysisMode: 'ai' | 'rule-based';
  modelName: string;
  unreportedDisclaimer: string;
  analyzedAt: string;
}

export type MobileTransactionEngineOutcome =
  | { valid: true; result: MobileTransactionEvalResult }
  | { valid: false; error: string; code: string; status: number };

export interface MobileHealthSnapshot {
  status: 'ok';
  aiAvailable: boolean;
  provider: 'groq' | 'openrouter' | 'gemini' | 'rule-based';
  model: string;
  ruleBasedReady: boolean;
  localOcrReady: boolean;
  reason?: string;
  timestamp: string;
}

export interface MobileApiRouterDeps {
  evaluateScamMessage: (input: AndroidSmsEngineInput) => Promise<ScamAnalysisResult>;
  evaluateTransaction: (
    input: MobileTransactionEngineInput
  ) => Promise<MobileTransactionEngineOutcome>;
  reportConfirmedThreatIncident: (
    input: AndroidIncidentInput
  ) => { incident: IncidentRecord; created: boolean };
  getHealthSnapshot: () => Promise<MobileHealthSnapshot>;
}

export interface MobileDetectedIndicator {
  category: string;
  flaggedText: string;
  explanation: string;
  severity: RiskLevel;
}

export interface MobileAnalysisResponse {
  isScam: boolean;
  riskLevel: RiskLevel;
  riskScore: number;
  threatType: string;
  explanation: string;
  recommendedAction: string;
  detectedIndicators: MobileDetectedIndicator[];
  classification: ThreatClassification;
  recommendedActions: string[];
  analysisMode: 'ai' | 'rule-based' | 'paused';
  modelName?: string;
  sourceChannel: ProtectionChannel;
  paused?: boolean;
  deduplicated: boolean;
  alertSaved: boolean;
  alertId?: string;
  eventId?: string;
  incidentCaseNumber?: string;
  analyzedAt: string;
}

interface AuthenticatedMobileCaller {
  userId: string;
  callerType: 'android_device' | 'user_session';
  device: AuthenticatedAndroidDevice | null;
  deviceLabel: string;
  scopeKey: string;
  consentGranted: boolean;
}

function requireMobileCallerAuth(
  req: Request,
  res: Response
): AuthenticatedMobileCaller | null {
  const androidDevice = authenticateAndroidDevice(req);
  if (androidDevice) {
    return {
      userId: androidDevice.userId,
      callerType: 'android_device',
      device: androidDevice,
      deviceLabel: androidDevice.deviceName,
      scopeKey: androidDevice.deviceId,
      consentGranted: androidDevice.consentGranted,
    };
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const rawToken = authHeader.slice(7).trim();
    const session = verifySessionToken(rawToken);
    if (session) {
      return {
        userId: session.userId,
        callerType: 'user_session',
        device: null,
        deviceLabel: session.displayName || 'FinShield Mobile Session',
        scopeKey: `session_${session.userId}`,
        consentGranted: false, // Session callers must pass explicit consentGranted: true for scan endpoints
      };
    }
  }

  res.status(401).json({
    error:
      'Valid mobile Bearer authentication required. Register via POST /api/android/devices/register or provide a FinShield Bearer session token.',
    code: 'MOBILE_UNAUTHORIZED',
  });
  return null;
}

function verifyMobileScanConsent(
  caller: AuthenticatedMobileCaller,
  reqBody: any,
  res: Response
): boolean {
  if (reqBody?.consentGranted === false) {
    res.status(403).json({
      error: 'Explicit user consent is revoked (consentGranted: false). Private content was not analyzed.',
      code: 'CONSENT_REQUIRED',
    });
    return false;
  }

  if (caller.callerType === 'android_device') {
    if (!caller.consentGranted) {
      res.status(403).json({
        error: 'User consent is currently disabled for this Android device.',
        code: 'CONSENT_REVOKED',
      });
      return false;
    }
    return true;
  }

  if (reqBody?.consentGranted !== true) {
    res.status(403).json({
      error:
        'Explicit user consent (consentGranted: true) is required before transmitting content for analysis.',
      code: 'CONSENT_REQUIRED',
    });
    return false;
  }

  return true;
}

function scoreToRiskLevel(score: number): RiskLevel {
  if (score >= 85) return 'Critical';
  if (score >= 70) return 'High';
  if (score >= 30) return 'Medium';
  return 'Low';
}

function scoreToClassification(score: number): ThreatClassification {
  if (score >= 70) return 'High Risk';
  if (score >= 30) return 'Suspicious';
  return 'Safe';
}

function buildPausedResponse(
  sourceChannel: ProtectionChannel,
  reason: string
): MobileAnalysisResponse {
  return {
    isScam: false,
    riskLevel: 'Low',
    riskScore: 0,
    threatType: 'Monitoring Paused',
    explanation: reason,
    recommendedAction: 'Resume Real-Time Protection in FinShield settings to analyze new notifications.',
    detectedIndicators: [],
    classification: 'Safe',
    recommendedActions: [
      'Resume Real-Time Protection in FinShield settings when ready.',
    ],
    analysisMode: 'paused',
    sourceChannel,
    paused: true,
    deduplicated: false,
    alertSaved: false,
    analyzedAt: new Date().toISOString(),
  };
}

function buildDeterministicDedupeRef(params: {
  userId: string;
  scopeKey: string;
  channel: string;
  explicitId?: string;
  sender?: string;
  content: string;
}): string {
  const cleanExplicit = typeof params.explicitId === 'string' ? params.explicitId.trim() : '';
  if (cleanExplicit) {
    return `mob:${params.scopeKey}:${cleanExplicit.slice(0, 96)}`;
  }
  // 10-minute bucket prevents duplicate NotificationListenerService post/update alerts
  const tenMinBucket = Math.floor(Date.now() / (10 * 60 * 1000));
  const fingerprint = sha256Hex(
    `${params.userId}|${params.channel}|${(params.sender || '').trim().toLowerCase()}|${params.content
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase()}|${tenMinBucket}`
  ).slice(0, 32);
  return `mob:auto:${params.channel}:${fingerprint}`;
}

function normalizeScamIndicators(indicators: ScamIndicator[]): MobileDetectedIndicator[] {
  return indicators.slice(0, 12).map((ind) => ({
    category: String(ind.category || 'Threat Indicator'),
    flaggedText: redactSensitiveTextForStorage(String(ind.flaggedText || '')).slice(0, 180),
    explanation: String(ind.explanation || '').slice(0, 320),
    severity:
      ind.severity === 'Critical' ||
      ind.severity === 'High' ||
      ind.severity === 'Medium' ||
      ind.severity === 'Low'
        ? ind.severity
        : 'Medium',
  }));
}

function extractHttpUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>()]+/gi) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;!?]+$/, '').trim();
    if (cleaned.length > 8 && cleaned.length <= 2048 && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
      if (out.length >= 5) break;
    }
  }
  return out;
}

function persistAndReportMobileDetection(params: {
  caller: AuthenticatedMobileCaller;
  channel: ProtectionChannel;
  integrationSource: IntegrationSourceId;
  incidentSource: IncidentRecord['source'];
  incidentTitlePrefix: string;
  externalRef: string;
  senderOrSource: string;
  subjectOrTarget: string;
  rawContent: string;
  classification: ThreatClassification;
  riskLevel: RiskLevel;
  riskScore: number;
  indicators: MobileDetectedIndicator[];
  explanation: string;
  recommendedActions: string[];
}): {
  eventId: string;
  alertId?: string;
  alertSaved: boolean;
  deduplicated: boolean;
  incidentCaseNumber?: string;
  detectedAt: string;
} {
  const redactedSnippet = redactSensitiveTextForStorage(params.rawContent);
  const indicatorStrings =
    params.indicators.length > 0
      ? params.indicators.map(
          (ind) =>
            `${ind.category}: ${ind.flaggedText || ind.explanation}`.slice(0, 200)
        )
      : ['No deceptive threat indicators detected'];

  const topAction =
    params.recommendedActions[0] ||
    (params.classification === 'Safe'
      ? 'No immediate fraud markers detected. Stay cautious with unsolicited requests.'
      : 'Do not click unverified links, approve collect requests, or share verification details.');

  const persisted = recordProtectionEventAndAlert({
    userId: params.caller.userId,
    externalRef: params.externalRef,
    channel: params.channel,
    integrationSource: params.integrationSource,
    senderOrSource: params.senderOrSource,
    subjectOrTarget: params.subjectOrTarget,
    contentSnippet: redactedSnippet,
    classification: params.classification,
    riskScore: params.riskScore,
    indicators: indicatorStrings,
    explanation: params.explanation,
    recommendedAction: topAction,
  });

  return {
    eventId: persisted.event.id,
    ...(persisted.notification?.id ? { alertId: persisted.notification.id } : {}),
    alertSaved: Boolean(persisted.notification),
    deduplicated: persisted.deduplicated,
    detectedAt: persisted.event.detectedAt,
  };
}

export function createMobileApiRouter(deps: MobileApiRouterDeps): express.Router {
  const router = express.Router();

  const healthLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    scope: 'mobile_health',
  });

  const analyzeLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 60,
    scope: 'mobile_analyze',
    keyFn: (req) => {
      const auth = String(req.headers.authorization || '');
      const ip = req.ip || 'unknown';
      return auth ? `${ip}:${sha256Hex(auth).slice(0, 12)}` : ip;
    },
  });

  const alertsLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    scope: 'mobile_alerts',
    keyFn: (req) => {
      const auth = String(req.headers.authorization || '');
      const ip = req.ip || 'unknown';
      return auth ? `${ip}:${sha256Hex(auth).slice(0, 12)}` : ip;
    },
  });

  // ===========================================================================
  // 1. GET /api/mobile/health
  // ===========================================================================
  router.get('/health', healthLimiter, async (_req: Request, res: Response) => {
    try {
      const health = await deps.getHealthSnapshot();
      return res.json({
        status: health.status,
        service: 'finshield-mobile-api',
        aiAvailable: health.aiAvailable,
        provider: health.provider,
        model: health.model,
        ruleBasedReady: health.ruleBasedReady,
        ...(health.reason ? { reason: health.reason } : {}),
        endpoints: [
          'GET /api/mobile/health',
          'POST /api/mobile/analyze-message',
          'POST /api/mobile/analyze-email',
          'POST /api/mobile/analyze-url',
          'POST /api/mobile/analyze-transaction',
          'GET /api/mobile/alerts',
          'POST /api/mobile/alerts',
        ],
        privacyGuarantees: {
          storesOtpOrPin: false,
          storesBankCredentials: false,
          whatsappAccessScope:
            'Posted notification previews only via explicit NotificationListenerService consent (never private chat databases).',
        },
        timestamp: health.timestamp,
      });
    } catch (err) {
      console.error('Mobile health check error:', err);
      return res.status(500).json({
        status: 'error',
        error: 'Unable to check mobile backend health.',
        code: 'MOBILE_HEALTH_ERROR',
      });
    }
  });

  // ===========================================================================
  // 2. POST /api/mobile/analyze-message (SMS, WhatsApp notification, general notification)
  // ===========================================================================
  router.post('/analyze-message', analyzeLimiter, async (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const caller = requireMobileCallerAuth(req, res);
    if (!caller) return;

    const body = req.body ?? {};
    if (!verifyMobileScanConsent(caller, body, res)) return;

    const rawChannel =
      typeof body.channel === 'string' ? body.channel.trim().toLowerCase() : 'sms';
    const allowedChannels = new Set(['sms', 'whatsapp', 'notification', 'payment_notification']);
    if (!allowedChannels.has(rawChannel)) {
      return res.status(400).json({
        error:
          'channel must be one of "sms", "whatsapp", "notification", or "payment_notification".',
        code: 'INVALID_CHANNEL',
      });
    }

    const messageTextRaw =
      typeof body.messageText === 'string'
        ? body.messageText
        : typeof body.message === 'string'
          ? body.message
          : typeof body.body === 'string'
            ? body.body
            : '';
    const messageText = messageTextRaw.trim();

    if (!messageText) {
      return res.status(400).json({
        error: 'messageText is required.',
        code: 'EMPTY_MESSAGE_TEXT',
      });
    }
    if (messageText.length > 4000) {
      return res.status(400).json({
        error: 'messageText exceeds the 4,000 character limit.',
        code: 'INPUT_TOO_LONG',
      });
    }

    const sourceMode =
      body.sourceMode === 'manual_scan' ? 'manual_scan' : 'auto_notification';
    const protectionChannel: ProtectionChannel =
      rawChannel === 'whatsapp'
        ? 'whatsapp'
        : rawChannel === 'payment_notification'
          ? 'upi'
          : 'sms';

    ensureUserProtectionRows(caller.userId);
    const settings = readSettings(caller.userId);

    if (sourceMode === 'auto_notification') {
      if (settings.masterStatus === 'paused') {
        return res.json(
          buildPausedResponse(
            protectionChannel,
            'Real-Time Protection is currently paused by the user.'
          )
        );
      }
      if (protectionChannel === 'sms' && !settings.smsEnabled) {
        return res.json(
          buildPausedResponse(
            protectionChannel,
            'SMS Threat Monitoring is currently disabled in user settings.'
          )
        );
      }
      if (protectionChannel === 'whatsapp' && !settings.whatsappEnabled) {
        return res.json(
          buildPausedResponse(
            protectionChannel,
            'WhatsApp notification preview analysis is disabled in user settings.'
          )
        );
      }
      if (protectionChannel === 'upi' && !settings.upiEnabled) {
        return res.json(
          buildPausedResponse(
            protectionChannel,
            'UPI & Payment Notification Monitoring is disabled in user settings.'
          )
        );
      }
      if (
        caller.device &&
        !caller.device.permissions.notificationListener &&
        !caller.device.permissions.smsMonitoring
      ) {
        return res.status(403).json({
          error:
            'Android Notification Listener or SMS Monitoring permission is required for automatic scanning.',
          code: 'PERMISSION_NOT_GRANTED',
        });
      }
    }

    const rawSender =
      typeof body.sender === 'string' && body.sender.trim()
        ? body.sender.trim()
        : rawChannel === 'whatsapp'
          ? 'WhatsApp Notification'
          : 'SMS Notification';
    const maskedSender = maskSenderIdentifier(rawSender);
    const externalRef = buildDeterministicDedupeRef({
      userId: caller.userId,
      scopeKey: caller.scopeKey,
      channel: rawChannel,
      explicitId:
        typeof body.notificationId === 'string'
          ? body.notificationId
          : typeof body.messageId === 'string'
            ? body.messageId
            : undefined,
      sender: maskedSender,
      content: messageText,
    });

    const channelLabel =
      rawChannel === 'whatsapp'
        ? 'WhatsApp Notification Preview'
        : rawChannel === 'payment_notification'
          ? 'Payment App Notification Preview'
          : rawChannel === 'notification'
            ? 'Android Notification Preview'
            : 'SMS';

    try {
      const analysis = await deps.evaluateScamMessage({
        trimmedMessage: messageText,
        channelLabel,
      });

      const normalizedIndicators = normalizeScamIndicators(analysis.detectedIndicators || []);
      const recommendedActions =
        analysis.recommendedActions.length > 0
          ? analysis.recommendedActions
          : [
              analysis.classification === 'Safe'
                ? 'No fraud markers found. Keep verification details private.'
                : 'Do not click unverified links or share OTPs/UPI PINs.',
            ];

      const saveSummary = persistAndReportMobileDetection({
        caller,
        channel: protectionChannel,
        integrationSource: 'android',
        incidentSource: 'Message Scanner',
        incidentTitlePrefix: `[Android ${rawChannel.toUpperCase()}]`,
        externalRef,
        senderOrSource: maskedSender,
        subjectOrTarget: analysis.scamTypeDetected,
        rawContent: messageText,
        classification: analysis.classification,
        riskLevel: analysis.riskCategory,
        riskScore: analysis.riskScore,
        indicators: normalizedIndicators,
        explanation: analysis.summary,
        recommendedActions,
      });

      let incidentCaseNumber: string | undefined;
      if (
        !saveSummary.deduplicated &&
        (analysis.classification === 'Suspicious' || analysis.classification === 'High Risk')
      ) {
        const incidentRes = deps.reportConfirmedThreatIncident({
          externalRef,
          title: `[Android ${rawChannel.toUpperCase()}] ${analysis.scamTypeDetected}`,
          source: 'Message Scanner',
          riskLevel: analysis.riskCategory,
          riskScore: analysis.riskScore,
          summary: `${analysis.classification} ${rawChannel.toUpperCase()} alert from ${maskedSender} (${caller.deviceLabel}): ${analysis.summary}`,
          rawDataSnippet: redactSensitiveTextForStorage(messageText),
          detectedIndicators: normalizedIndicators.map(
            (i) => `${i.category}: ${i.flaggedText || i.explanation}`
          ),
          recommendedActions,
        });
        incidentCaseNumber = incidentRes.incident.caseNumber;
      }

      const responsePayload: MobileAnalysisResponse = {
        isScam: analysis.classification !== 'Safe',
        riskLevel: analysis.riskCategory,
        riskScore: analysis.riskScore,
        threatType: analysis.scamTypeDetected,
        explanation: analysis.summary,
        recommendedAction: recommendedActions[0],
        detectedIndicators: normalizedIndicators,
        classification: analysis.classification,
        recommendedActions,
        analysisMode: analysis.analysisMode || (analysis.aiPowered ? 'ai' : 'rule-based'),
        ...(analysis.modelName ? { modelName: analysis.modelName } : {}),
        sourceChannel: protectionChannel,
        deduplicated: saveSummary.deduplicated,
        alertSaved: saveSummary.alertSaved,
        ...(saveSummary.alertId ? { alertId: saveSummary.alertId } : {}),
        eventId: saveSummary.eventId,
        ...(incidentCaseNumber ? { incidentCaseNumber } : {}),
        analyzedAt: saveSummary.detectedAt,
      };

      return res.status(saveSummary.deduplicated ? 200 : 201).json(responsePayload);
    } catch (err) {
      console.error('Mobile message analysis error:', err);
      return res.status(500).json({
        error: 'Unable to analyze message content right now.',
        code: 'MOBILE_MESSAGE_ANALYSIS_ERROR',
      });
    }
  });

  // ===========================================================================
  // 3. POST /api/mobile/analyze-email (Gmail NotificationListener + Gmail OAuth API)
  // ===========================================================================
  router.post('/analyze-email', analyzeLimiter, async (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const caller = requireMobileCallerAuth(req, res);
    if (!caller) return;

    const body = req.body ?? {};
    if (!verifyMobileScanConsent(caller, body, res)) return;

    const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 300) : '';
    const rawEmailBody =
      typeof body.body === 'string'
        ? body.body.trim()
        : typeof body.snippet === 'string'
          ? body.snippet.trim()
          : typeof body.messageText === 'string'
            ? body.messageText.trim()
            : '';
    const senderRaw =
      typeof body.sender === 'string'
        ? body.sender.trim()
        : typeof body.from === 'string'
          ? body.from.trim()
          : 'Gmail Sender';
    const senderLabel = maskSenderIdentifier(senderRaw);

    const explicitUrls = Array.isArray(body.urls)
      ? body.urls
          .filter((u: unknown) => typeof u === 'string' && u.trim().length > 0)
          .map((u: string) => u.trim().slice(0, 2048))
          .slice(0, 5)
      : [];

    if (!subject && !rawEmailBody) {
      return res.status(400).json({
        error: 'Email subject or body/snippet is required.',
        code: 'EMPTY_EMAIL_CONTENT',
      });
    }
    if (subject.length + rawEmailBody.length > 12000) {
      return res.status(400).json({
        error: 'Combined email subject and body exceeds the 12,000 character limit.',
        code: 'INPUT_TOO_LONG',
      });
    }

    const emailSource = body.source === 'gmail_api' ? 'gmail_api' : 'gmail_notification';
    const sourceMode =
      body.sourceMode === 'manual_scan' ? 'manual_scan' : 'auto_notification';

    ensureUserProtectionRows(caller.userId);
    const settings = readSettings(caller.userId);

    if (sourceMode === 'auto_notification') {
      if (settings.masterStatus === 'paused') {
        return res.json(
          buildPausedResponse('gmail', 'Real-Time Protection is currently paused by the user.')
        );
      }
      if (!settings.gmailEnabled) {
        return res.json(
          buildPausedResponse('gmail', 'Gmail Phishing Monitoring is disabled in user settings.')
        );
      }
    }

    const emailBodyTruncated = rawEmailBody.slice(0, 6000);
    const allUrls = Array.from(
      new Set([...explicitUrls, ...extractHttpUrlsFromText(emailBodyTruncated)])
    ).slice(0, 5);

    const compositePromptText = [
      `From: ${senderLabel}`,
      subject ? `Subject: ${subject}` : '',
      emailBodyTruncated ? `Content:\n${emailBodyTruncated}` : '',
      allUrls.length > 0 ? `Embedded URLs:\n${allUrls.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const externalRef = buildDeterministicDedupeRef({
      userId: caller.userId,
      scopeKey: caller.scopeKey,
      channel: 'gmail',
      explicitId:
        typeof body.messageId === 'string'
          ? body.messageId
          : typeof body.notificationId === 'string'
            ? body.notificationId
            : undefined,
      sender: senderLabel,
      content: `${subject}|${emailBodyTruncated.slice(0, 1000)}`,
    });

    try {
      const analysis = await deps.evaluateScamMessage({
        trimmedMessage: compositePromptText,
        channelLabel:
          emailSource === 'gmail_api' ? 'Gmail OAuth Email' : 'Gmail Notification Preview',
      });

      let finalScore = analysis.riskScore;
      let finalRiskLevel = analysis.riskCategory;
      let finalClassification = analysis.classification;
      let finalThreatType = analysis.scamTypeDetected;
      let finalExplanation = analysis.summary;
      const combinedIndicators = normalizeScamIndicators(analysis.detectedIndicators || []);
      const combinedActions = [...(analysis.recommendedActions || [])];

      // Reuse existing URL safety engine across extracted email URLs
      for (const candidateUrl of allUrls) {
        const urlCheck = scanUrlSafety(candidateUrl);
        if (urlCheck.valid && urlCheck.result && urlCheck.result.riskScore >= 50) {
          if (urlCheck.result.riskScore > finalScore) {
            finalScore = urlCheck.result.riskScore;
            finalRiskLevel = urlCheck.result.riskCategory;
            finalClassification = scoreToClassification(finalScore);
            finalThreatType = urlCheck.result.brandImpersonation
              ? `Phishing Email (${urlCheck.result.brandImpersonation} Lookalike Link)`
              : 'Phishing Email with Malicious URL';
            finalExplanation = `${analysis.summary} Flagged embedded link (${urlCheck.result.domain}, ${urlCheck.result.riskScore}/100).`;
          }
          for (const uInd of urlCheck.result.indicators.filter((i) => i.level !== 'safe')) {
            combinedIndicators.push({
              category: 'Embedded Phishing Link',
              flaggedText: `${urlCheck.result.domain}: ${uInd.name}`,
              explanation: uInd.detail,
              severity: uInd.level === 'danger' ? 'High' : 'Medium',
            });
          }
          for (const act of urlCheck.result.recommendedActions) {
            if (!combinedActions.includes(act)) {
              combinedActions.push(act);
            }
          }
        }
      }

      const finalActions =
        combinedActions.length > 0
          ? combinedActions.slice(0, 5)
          : [
              finalClassification === 'Safe'
                ? 'No obvious phishing markers found. Verify sender address domain before replying.'
                : 'Do not click links, download attachments, or reply with sensitive account details.',
            ];

      const integrationSource: IntegrationSourceId =
        emailSource === 'gmail_api' ? 'gmail' : 'android';

      const saveSummary = persistAndReportMobileDetection({
        caller,
        channel: 'gmail',
        integrationSource,
        incidentSource: 'Message Scanner',
        incidentTitlePrefix: '[Android Gmail]',
        externalRef,
        senderOrSource: senderLabel,
        subjectOrTarget: subject || finalThreatType,
        rawContent: compositePromptText,
        classification: finalClassification,
        riskLevel: finalRiskLevel,
        riskScore: finalScore,
        indicators: combinedIndicators.slice(0, 12),
        explanation: finalExplanation,
        recommendedActions: finalActions,
      });

      let incidentCaseNumber: string | undefined;
      if (
        !saveSummary.deduplicated &&
        (finalClassification === 'Suspicious' || finalClassification === 'High Risk')
      ) {
        const incidentRes = deps.reportConfirmedThreatIncident({
          externalRef,
          title: `[Android Gmail] ${subject || finalThreatType}`,
          source: 'Message Scanner',
          riskLevel: finalRiskLevel,
          riskScore: finalScore,
          summary: `${finalClassification} Gmail alert from ${senderLabel} (${caller.deviceLabel}): ${finalExplanation}`,
          rawDataSnippet: redactSensitiveTextForStorage(compositePromptText),
          detectedIndicators: combinedIndicators
            .slice(0, 12)
            .map((i) => `${i.category}: ${i.flaggedText || i.explanation}`),
          recommendedActions: finalActions,
        });
        incidentCaseNumber = incidentRes.incident.caseNumber;
      }

      const responsePayload: MobileAnalysisResponse = {
        isScam: finalClassification !== 'Safe',
        riskLevel: finalRiskLevel,
        riskScore: finalScore,
        threatType: finalThreatType,
        explanation: finalExplanation,
        recommendedAction: finalActions[0],
        detectedIndicators: combinedIndicators.slice(0, 12),
        classification: finalClassification,
        recommendedActions: finalActions,
        analysisMode: analysis.analysisMode || (analysis.aiPowered ? 'ai' : 'rule-based'),
        ...(analysis.modelName ? { modelName: analysis.modelName } : {}),
        sourceChannel: 'gmail',
        deduplicated: saveSummary.deduplicated,
        alertSaved: saveSummary.alertSaved,
        ...(saveSummary.alertId ? { alertId: saveSummary.alertId } : {}),
        eventId: saveSummary.eventId,
        ...(incidentCaseNumber ? { incidentCaseNumber } : {}),
        analyzedAt: saveSummary.detectedAt,
      };

      return res.status(saveSummary.deduplicated ? 200 : 201).json(responsePayload);
    } catch (err) {
      console.error('Mobile email analysis error:', err);
      return res.status(500).json({
        error: 'Unable to analyze email content right now.',
        code: 'MOBILE_EMAIL_ANALYSIS_ERROR',
      });
    }
  });

  // ===========================================================================
  // 4. POST /api/mobile/analyze-url (Reuses scanUrlSafety engine)
  // ===========================================================================
  router.post('/analyze-url', analyzeLimiter, (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const caller = requireMobileCallerAuth(req, res);
    if (!caller) return;

    const body = req.body ?? {};
    if (!verifyMobileScanConsent(caller, body, res)) return;

    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) {
      return res.status(400).json({
        error: 'url is required.',
        code: 'EMPTY_URL',
      });
    }
    if (rawUrl.length > 2048) {
      return res.status(400).json({
        error: 'url exceeds the 2,048 character limit.',
        code: 'INPUT_TOO_LONG',
      });
    }

    const sourceMode = body.sourceMode === 'auto_notification' ? 'auto_notification' : 'manual_scan';
    ensureUserProtectionRows(caller.userId);
    const settings = readSettings(caller.userId);

    if (sourceMode === 'auto_notification') {
      if (settings.masterStatus === 'paused' || !settings.urlEnabled) {
        return res.json(
          buildPausedResponse(
            'browser_url',
            'URL safety protection is currently paused in user settings.'
          )
        );
      }
    }

    const urlOutcome = scanUrlSafety(rawUrl);
    if (!urlOutcome.valid || !urlOutcome.result) {
      return res.status(400).json({
        error: urlOutcome.error || 'Invalid URL.',
        code: 'INVALID_URL',
      });
    }

    const result = urlOutcome.result;
    const classification: ThreatClassification =
      result.riskCategory === 'Critical' || result.riskCategory === 'High'
        ? 'High Risk'
        : result.riskCategory === 'Medium'
          ? 'Suspicious'
          : 'Safe';
    const isScam = classification !== 'Safe';
    const threatType = result.brandImpersonation
      ? `Phishing / Brand Impersonation (${result.brandImpersonation})`
      : classification === 'Safe'
        ? 'No Immediate URL Phishing Markers'
        : classification === 'High Risk'
          ? 'High-Risk Phishing URL'
          : 'Suspicious Link';

    const dangerOrWarnIndicators = result.indicators.filter((i) => i.level !== 'safe');
    const detectedIndicators: MobileDetectedIndicator[] = result.indicators.map((ind) => ({
      category: 'URL Security',
      flaggedText: ind.name,
      explanation: ind.detail,
      severity:
        ind.level === 'danger' ? 'High' : ind.level === 'warning' ? 'Medium' : 'Low',
    }));

    const explanation =
      dangerOrWarnIndicators.length > 0
        ? `Scanned ${result.domain} (${result.riskScore}/100): ${dangerOrWarnIndicators
            .slice(0, 2)
            .map((i) => i.detail)
            .join(' ')}`
        : `Scanned ${result.domain} (${result.riskScore}/100): Uses HTTPS and no structural spoofing, IP-host, or deceptive keyword patterns were found.`;

    const senderLabel =
      typeof body.sender === 'string' && body.sender.trim()
        ? maskSenderIdentifier(body.sender)
        : `Android (${typeof body.source === 'string' ? body.source.slice(0, 30) : 'link'})`;

    const integrationSource: IntegrationSourceId =
      body.source === 'chrome' ? 'chrome' : 'android';

    const externalRef = buildDeterministicDedupeRef({
      userId: caller.userId,
      scopeKey: caller.scopeKey,
      channel: 'browser_url',
      explicitId:
        typeof body.notificationId === 'string' ? body.notificationId : undefined,
      sender: senderLabel,
      content: result.url,
    });

    const saveSummary = persistAndReportMobileDetection({
      caller,
      channel: 'browser_url',
      integrationSource,
      incidentSource: 'URL Scanner',
      incidentTitlePrefix: '[Android URL]',
      externalRef,
      senderOrSource: senderLabel,
      subjectOrTarget: result.domain,
      rawContent: result.url,
      classification,
      riskLevel: result.riskCategory,
      riskScore: result.riskScore,
      indicators: detectedIndicators,
      explanation,
      recommendedActions: result.recommendedActions,
    });

    let incidentCaseNumber: string | undefined;
    if (!saveSummary.deduplicated && isScam) {
      const incidentRes = deps.reportConfirmedThreatIncident({
        externalRef,
        title: `[Android URL] ${threatType} (${result.domain})`,
        source: 'URL Scanner',
        riskLevel: result.riskCategory,
        riskScore: result.riskScore,
        summary: `${classification} URL from ${senderLabel} (${caller.deviceLabel}): ${explanation}`,
        rawDataSnippet: redactSensitiveTextForStorage(result.url),
        detectedIndicators: detectedIndicators.map(
          (i) => `${i.flaggedText}: ${i.explanation}`
        ),
        recommendedActions: result.recommendedActions,
      });
      incidentCaseNumber = incidentRes.incident.caseNumber;
    }

    const responsePayload: MobileAnalysisResponse = {
      isScam,
      riskLevel: result.riskCategory,
      riskScore: result.riskScore,
      threatType,
      explanation,
      recommendedAction:
        result.recommendedActions[0] ||
        'Verify the official organization domain before opening.',
      detectedIndicators,
      classification,
      recommendedActions: result.recommendedActions,
      analysisMode: 'rule-based',
      modelName: 'FinShield Deterministic URL Engine',
      sourceChannel: 'browser_url',
      deduplicated: saveSummary.deduplicated,
      alertSaved: saveSummary.alertSaved,
      ...(saveSummary.alertId ? { alertId: saveSummary.alertId } : {}),
      eventId: saveSummary.eventId,
      ...(incidentCaseNumber ? { incidentCaseNumber } : {}),
      analyzedAt: saveSummary.detectedAt,
    };

    return res.status(saveSummary.deduplicated ? 200 : 201).json(responsePayload);
  });

  // ===========================================================================
  // 5. POST /api/mobile/analyze-transaction (UPI / Payment App Notifications)
  // ===========================================================================
  router.post('/analyze-transaction', analyzeLimiter, async (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const caller = requireMobileCallerAuth(req, res);
    if (!caller) return;

    const body = req.body ?? {};
    if (!verifyMobileScanConsent(caller, body, res)) return;

    const sourceMode =
      body.sourceMode === 'manual_scan' ? 'manual_scan' : 'auto_notification';
    ensureUserProtectionRows(caller.userId);
    const settings = readSettings(caller.userId);

    if (sourceMode === 'auto_notification') {
      if (settings.masterStatus === 'paused' || !settings.upiEnabled) {
        return res.json(
          buildPausedResponse(
            'upi',
            'UPI & Transaction Risk Monitoring is currently paused in user settings.'
          )
        );
      }
      if (
        caller.device &&
        !caller.device.permissions.upiAlerts &&
        !caller.device.permissions.notificationListener
      ) {
        return res.status(403).json({
          error:
            'UPI alert or Notification Listener permission has not been granted on this device.',
          code: 'PERMISSION_NOT_GRANTED',
        });
      }
    }

    const rawUpiId = typeof body.upiId === 'string' ? body.upiId.trim() : '';
    const notificationText =
      typeof body.notificationText === 'string'
        ? body.notificationText.trim()
        : typeof body.messageText === 'string'
          ? body.messageText.trim()
          : '';
    const appPackage =
      typeof body.appPackage === 'string' ? body.appPackage.trim().slice(0, 80) : '';

    if (!rawUpiId && !notificationText) {
      return res.status(400).json({
        error: 'Provide either upiId or payment notificationText to analyze.',
        code: 'INVALID_TRANSACTION_INPUT',
      });
    }
    if (notificationText.length > 4000) {
      return res.status(400).json({
        error: 'notificationText exceeds the 4,000 character limit.',
        code: 'INPUT_TOO_LONG',
      });
    }

    try {
      // Path A: Structured UPI transaction evaluation (reusing existing FinShield UPI + AI engine)
      if (rawUpiId) {
        const numericAmount =
          body.amount === undefined || body.amount === null || body.amount === ''
            ? 1
            : Number(body.amount);

        const evalOutcome = await deps.evaluateTransaction({
          upiId: rawUpiId,
          preferredPspHandle:
            typeof body.preferredPspHandle === 'string' ? body.preferredPspHandle : undefined,
          recipientName:
            typeof body.recipientName === 'string' ? body.recipientName.slice(0, 100) : undefined,
          amount: numericAmount,
          transactionNote:
            typeof body.transactionNote === 'string'
              ? body.transactionNote.slice(0, 140)
              : notificationText.slice(0, 140) || undefined,
          transactionRef:
            typeof body.transactionRef === 'string' ? body.transactionRef.slice(0, 35) : undefined,
          qrMode: typeof body.qrMode === 'string' ? body.qrMode.slice(0, 20) : undefined,
          qrSource: typeof body.qrSource === 'string' ? body.qrSource.slice(0, 20) : 'android',
        });

        if (!evalOutcome.valid) {
          return res.status(evalOutcome.status).json({
            error: evalOutcome.error,
            code: evalOutcome.code,
          });
        }

        const txResult = evalOutcome.result;
        const classification: ThreatClassification =
          txResult.verdict === 'High Risk'
            ? 'High Risk'
            : txResult.verdict === 'Suspicious'
              ? 'Suspicious'
              : 'Safe';
        const isScam = classification !== 'Safe';
        const detectedIndicators: MobileDetectedIndicator[] = txResult.warnings.map((w) => ({
          category: w.category || 'Payment Risk',
          flaggedText: w.title,
          explanation: w.explanation,
          severity: w.severity,
        }));

        const threatType =
          classification === 'High Risk'
            ? txResult.paymentBlocked
              ? 'Blocked / High-Risk UPI Transaction'
              : 'High-Risk UPI Payment Trap'
            : classification === 'Suspicious'
              ? 'Suspicious UPI Payment Context'
              : 'Low-Risk VPA Syntax Check (Owner Unverified)';

        const rawSummaryContent = [
          `VPA: ${txResult.effectiveVpa}`,
          `Amount: ₹${txResult.amount}`,
          txResult.transactionNote ? `Note: ${txResult.transactionNote}` : '',
          notificationText ? `Notification: ${notificationText}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const senderLabel = appPackage || maskSenderIdentifier(txResult.effectiveVpa);
        const externalRef = buildDeterministicDedupeRef({
          userId: caller.userId,
          scopeKey: caller.scopeKey,
          channel: 'upi',
          explicitId:
            typeof body.notificationId === 'string' ? body.notificationId : undefined,
          sender: txResult.effectiveVpa,
          content: rawSummaryContent,
        });

        const saveSummary = persistAndReportMobileDetection({
          caller,
          channel: 'upi',
          integrationSource: 'android',
          incidentSource: 'FinShield Secure Pay',
          incidentTitlePrefix: '[Android UPI]',
          externalRef,
          senderOrSource: senderLabel,
          subjectOrTarget: txResult.effectiveVpa,
          rawContent: rawSummaryContent,
          classification,
          riskLevel: txResult.riskCategory,
          riskScore: txResult.riskScore,
          indicators: detectedIndicators,
          explanation: txResult.aiSummary,
          recommendedActions: txResult.recommendedActions,
        });

        let incidentCaseNumber: string | undefined;
        if (!saveSummary.deduplicated && isScam) {
          const incidentRes = deps.reportConfirmedThreatIncident({
            externalRef,
            title: `[Android UPI] ${threatType} (${txResult.effectiveVpa})`,
            source: 'FinShield Secure Pay',
            riskLevel: txResult.riskCategory,
            riskScore: txResult.riskScore,
            summary: `${classification} UPI risk for ${txResult.effectiveVpa} (₹${txResult.amount}): ${txResult.aiSummary}`,
            rawDataSnippet: redactSensitiveTextForStorage(rawSummaryContent),
            detectedIndicators: detectedIndicators.map(
              (i) => `${i.flaggedText}: ${i.explanation}`
            ),
            recommendedActions: txResult.recommendedActions,
          });
          incidentCaseNumber = incidentRes.incident.caseNumber;
        }

        const responsePayload: MobileAnalysisResponse = {
          isScam,
          riskLevel: txResult.riskCategory,
          riskScore: txResult.riskScore,
          threatType,
          explanation: `${txResult.aiSummary} ${txResult.unreportedDisclaimer}`,
          recommendedAction:
            txResult.recommendedActions[0] ||
            'Verify the bank-registered recipient name inside your UPI app before approving.',
          detectedIndicators,
          classification,
          recommendedActions: txResult.recommendedActions,
          analysisMode: txResult.analysisMode,
          modelName: txResult.modelName,
          sourceChannel: 'upi',
          deduplicated: saveSummary.deduplicated,
          alertSaved: saveSummary.alertSaved,
          ...(saveSummary.alertId ? { alertId: saveSummary.alertId } : {}),
          eventId: saveSummary.eventId,
          ...(incidentCaseNumber ? { incidentCaseNumber } : {}),
          analyzedAt: saveSummary.detectedAt,
        };

        return res.status(saveSummary.deduplicated ? 200 : 201).json(responsePayload);
      }

      // Path B: Payment app notification preview without structured upiId
      const analysis = await deps.evaluateScamMessage({
        trimmedMessage: notificationText,
        channelLabel: `Payment App Notification${appPackage ? ` (${appPackage})` : ''}`,
      });

      const normalizedIndicators = normalizeScamIndicators(analysis.detectedIndicators || []);
      const recommendedActions =
        analysis.recommendedActions.length > 0
          ? analysis.recommendedActions
          : [
              analysis.classification === 'Safe'
                ? 'Verify the recipient inside your official payment app before confirming.'
                : 'Do NOT enter your UPI PIN to receive money or claim refunds.',
            ];

      const senderLabel = appPackage || 'Payment App Notification';
      const externalRef = buildDeterministicDedupeRef({
        userId: caller.userId,
        scopeKey: caller.scopeKey,
        channel: 'upi',
        explicitId:
          typeof body.notificationId === 'string' ? body.notificationId : undefined,
        sender: senderLabel,
        content: notificationText,
      });

      const saveSummary = persistAndReportMobileDetection({
        caller,
        channel: 'upi',
        integrationSource: 'android',
        incidentSource: 'FinShield Secure Pay',
        incidentTitlePrefix: '[Android Payment Alert]',
        externalRef,
        senderOrSource: senderLabel,
        subjectOrTarget: analysis.scamTypeDetected,
        rawContent: notificationText,
        classification: analysis.classification,
        riskLevel: analysis.riskCategory,
        riskScore: analysis.riskScore,
        indicators: normalizedIndicators,
        explanation: analysis.summary,
        recommendedActions,
      });

      let incidentCaseNumber: string | undefined;
      if (
        !saveSummary.deduplicated &&
        (analysis.classification === 'Suspicious' || analysis.classification === 'High Risk')
      ) {
        const incidentRes = deps.reportConfirmedThreatIncident({
          externalRef,
          title: `[Android Payment Alert] ${analysis.scamTypeDetected}`,
          source: 'FinShield Secure Pay',
          riskLevel: analysis.riskCategory,
          riskScore: analysis.riskScore,
          summary: `${analysis.classification} payment notification (${senderLabel}): ${analysis.summary}`,
          rawDataSnippet: redactSensitiveTextForStorage(notificationText),
          detectedIndicators: normalizedIndicators.map(
            (i) => `${i.category}: ${i.flaggedText || i.explanation}`
          ),
          recommendedActions,
        });
        incidentCaseNumber = incidentRes.incident.caseNumber;
      }

      const responsePayload: MobileAnalysisResponse = {
        isScam: analysis.classification !== 'Safe',
        riskLevel: analysis.riskCategory,
        riskScore: analysis.riskScore,
        threatType: analysis.scamTypeDetected,
        explanation: analysis.summary,
        recommendedAction: recommendedActions[0],
        detectedIndicators: normalizedIndicators,
        classification: analysis.classification,
        recommendedActions,
        analysisMode: analysis.analysisMode || (analysis.aiPowered ? 'ai' : 'rule-based'),
        ...(analysis.modelName ? { modelName: analysis.modelName } : {}),
        sourceChannel: 'upi',
        deduplicated: saveSummary.deduplicated,
        alertSaved: saveSummary.alertSaved,
        ...(saveSummary.alertId ? { alertId: saveSummary.alertId } : {}),
        eventId: saveSummary.eventId,
        ...(incidentCaseNumber ? { incidentCaseNumber } : {}),
        analyzedAt: saveSummary.detectedAt,
      };

      return res.status(saveSummary.deduplicated ? 200 : 201).json(responsePayload);
    } catch (err) {
      console.error('Mobile transaction analysis error:', err);
      return res.status(500).json({
        error: 'Unable to analyze transaction right now.',
        code: 'MOBILE_TRANSACTION_ANALYSIS_ERROR',
      });
    }
  });

  // ===========================================================================
  // 6. GET /api/mobile/alerts (Fetch threat events & notification alerts)
  // ===========================================================================
  router.get('/alerts', alertsLimiter, (req: Request, res: Response) => {
    const caller = requireMobileCallerAuth(req, res);
    if (!caller) return;

    ensureUserProtectionRows(caller.userId);
    const settings = readSettings(caller.userId);

    const channelFilter =
      typeof req.query.channel === 'string' &&
      ['sms', 'gmail', 'whatsapp', 'browser_url', 'upi'].includes(req.query.channel)
        ? req.query.channel
        : null;
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(100, Math.round(rawLimit)))
      : 30;
    const unreadOnly = req.query.unreadOnly === 'true';

    const eventRows = (
      channelFilter
        ? db
            .prepare(
              `SELECT id, channel, integration_source, sender_or_source, subject_or_target,
                      content_snippet, classification, risk_score, indicators_json,
                      explanation, recommended_action, detected_at
               FROM protection_events
               WHERE user_id = ? AND channel = ?
               ORDER BY detected_at DESC
               LIMIT ?`
            )
            .all(caller.userId, channelFilter, limit)
        : db
            .prepare(
              `SELECT id, channel, integration_source, sender_or_source, subject_or_target,
                      content_snippet, classification, risk_score, indicators_json,
                      explanation, recommended_action, detected_at
               FROM protection_events
               WHERE user_id = ?
               ORDER BY detected_at DESC
               LIMIT ?`
            )
            .all(caller.userId, limit)
    ) as Array<any>;

    const alerts: Array<
      RealTimeThreatEvent & { riskLevel: RiskLevel; isScam: boolean }
    > = eventRows.map((row) => {
      let indicators: string[] = [];
      try {
        const parsed = JSON.parse(row.indicators_json || '[]');
        if (Array.isArray(parsed)) {
          indicators = parsed.filter((item) => typeof item === 'string');
        }
      } catch {
        indicators = [];
      }
      const riskScore = Number(row.risk_score || 0);
      return {
        id: row.id,
        channel: row.channel,
        integrationSource: row.integration_source,
        senderOrSource: row.sender_or_source,
        subjectOrTarget: row.subject_or_target,
        contentSnippet: row.content_snippet,
        classification: row.classification,
        riskLevel: scoreToRiskLevel(riskScore),
        isScam: row.classification !== 'Safe',
        riskScore,
        indicators,
        explanation: row.explanation,
        recommendedAction: row.recommended_action,
        detectedAt: row.detected_at,
      };
    });

    const riskFilter =
      typeof req.query.riskLevel === 'string' ? req.query.riskLevel.trim() : '';
    const filteredAlerts = riskFilter
      ? alerts.filter(
          (a) => a.riskLevel === riskFilter || a.classification === riskFilter
        )
      : alerts;

    const notifClauses = ['user_id = ?'];
    const notifParams: Array<string | number> = [caller.userId];
    if (channelFilter) {
      notifClauses.push('channel = ?');
      notifParams.push(channelFilter);
    }
    if (unreadOnly) {
      notifClauses.push('read = 0');
    }
    notifParams.push(limit);

    const notifRows = db
      .prepare(
        `SELECT id, event_id, channel, classification, title, message, read, created_at
         FROM protection_notifications
         WHERE ${notifClauses.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(...notifParams) as Array<any>;

    const notifications: ProtectionNotificationItem[] = notifRows.map((row) => ({
      id: row.id,
      ...(row.event_id ? { eventId: row.event_id } : {}),
      channel: row.channel,
      classification: row.classification,
      title: row.title,
      message: row.message,
      read: Boolean(row.read),
      createdAt: row.created_at,
    }));

    const statsRow = db
      .prepare(
        `SELECT
           COUNT(*) as total_scanned,
           SUM(CASE WHEN classification = 'Safe' THEN 1 ELSE 0 END) as safe_count,
           SUM(CASE WHEN classification = 'Suspicious' THEN 1 ELSE 0 END) as suspicious_count,
           SUM(CASE WHEN classification = 'High Risk' THEN 1 ELSE 0 END) as high_risk_count
         FROM protection_events
         WHERE user_id = ?`
      )
      .get(caller.userId) as any;

    const unreadRow = db
      .prepare(
        `SELECT COUNT(*) as unread_count
         FROM protection_notifications
         WHERE user_id = ? AND read = 0`
      )
      .get(caller.userId) as { unread_count: number } | undefined;

    return res.json({
      masterStatus: settings.masterStatus,
      count: filteredAlerts.length,
      alerts: filteredAlerts,
      notifications,
      stats: {
        totalScanned: Number(statsRow?.total_scanned || 0),
        safeCount: Number(statsRow?.safe_count || 0),
        suspiciousCount: Number(statsRow?.suspicious_count || 0),
        highRiskCount: Number(statsRow?.high_risk_count || 0),
        unreadNotifications: Number(unreadRow?.unread_count || 0),
      },
      fetchedAt: new Date().toISOString(),
    });
  });

  // ===========================================================================
  // 7. POST /api/mobile/alerts (Acknowledge alerts OR sync a vetted mobile alert)
  // ===========================================================================
  router.post('/alerts', alertsLimiter, (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const caller = requireMobileCallerAuth(req, res);
    if (!caller) return;

    const body = req.body ?? {};
    ensureUserProtectionRows(caller.userId);

    // Mode A: Acknowledge / mark alert notification(s) as read
    if (
      body.action === 'acknowledge' ||
      body.markAllRead === true ||
      (typeof body.notificationId === 'string' && body.notificationId.trim().length > 0 && !body.explanation)
    ) {
      if (body.markAllRead === true) {
        const result = db
          .prepare(`UPDATE protection_notifications SET read = 1 WHERE user_id = ? AND read = 0`)
          .run(caller.userId);
        return res.json({
          acknowledged: true,
          markAllRead: true,
          updatedCount: Number(result.changes || 0),
        });
      }

      const notifId =
        typeof body.notificationId === 'string' ? body.notificationId.trim() : '';
      if (!notifId) {
        return res.status(400).json({
          error: 'notificationId or markAllRead: true is required to acknowledge an alert.',
          code: 'INVALID_ALERT_ACK',
        });
      }

      const result = db
        .prepare(
          `UPDATE protection_notifications SET read = 1 WHERE id = ? AND user_id = ?`
        )
        .run(notifId, caller.userId);
      if (!result.changes) {
        return res.status(404).json({
          error: 'Notification alert not found for this account.',
          code: 'ALERT_NOT_FOUND',
        });
      }
      return res.json({
        acknowledged: true,
        notificationId: notifId,
      });
    }

    // Mode B: Save/sync a client-reported threat alert into FinShield storage
    if (!verifyMobileScanConsent(caller, body, res)) return;

    const channelRaw =
      typeof body.channel === 'string' ? body.channel.trim().toLowerCase() : '';
    const validChannels = new Set<ProtectionChannel>([
      'sms',
      'gmail',
      'whatsapp',
      'browser_url',
      'upi',
    ]);
    if (!validChannels.has(channelRaw as ProtectionChannel)) {
      return res.status(400).json({
        error: 'channel must be one of sms, gmail, whatsapp, browser_url, or upi.',
        code: 'INVALID_CHANNEL',
      });
    }
    const channel = channelRaw as ProtectionChannel;

    const threatType =
      typeof body.threatType === 'string' && body.threatType.trim()
        ? body.threatType.trim().slice(0, 200)
        : typeof body.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 200)
          : '';
    const explanation =
      typeof body.explanation === 'string' && body.explanation.trim()
        ? body.explanation.trim().slice(0, 600)
        : typeof body.summary === 'string' && body.summary.trim()
          ? body.summary.trim().slice(0, 600)
          : '';

    if (!threatType || !explanation) {
      return res.status(400).json({
        error: 'threatType (or title) and explanation (or summary) are required to save an alert.',
        code: 'INVALID_ALERT_INPUT',
      });
    }

    const numericScore = Number(body.riskScore);
    const riskScore = Number.isFinite(numericScore)
      ? Math.max(0, Math.min(100, Math.round(numericScore)))
      : 50;

    const classification: ThreatClassification =
      body.classification === 'High Risk' || body.classification === 'Suspicious' || body.classification === 'Safe'
        ? body.classification
        : scoreToClassification(riskScore);
    const riskLevel = scoreToRiskLevel(riskScore);

    const rawSnippet =
      typeof body.contentSnippet === 'string' && body.contentSnippet.trim()
        ? body.contentSnippet.trim().slice(0, 1200)
        : explanation;
    const senderLabel =
      typeof body.sender === 'string' && body.sender.trim()
        ? maskSenderIdentifier(body.sender)
        : caller.deviceLabel;

    const indicators: MobileDetectedIndicator[] = Array.isArray(body.detectedIndicators)
      ? body.detectedIndicators.slice(0, 10).map((item: any) =>
          typeof item === 'string'
            ? {
                category: 'Mobile Alert Indicator',
                flaggedText: redactSensitiveTextForStorage(item).slice(0, 180),
                explanation: redactSensitiveTextForStorage(item).slice(0, 280),
                severity: riskLevel,
              }
            : {
                category: String(item?.category || 'Mobile Alert Indicator').slice(0, 80),
                flaggedText: redactSensitiveTextForStorage(String(item?.flaggedText || '')).slice(0, 180),
                explanation: redactSensitiveTextForStorage(String(item?.explanation || '')).slice(0, 280),
                severity:
                  item?.severity === 'Critical' ||
                  item?.severity === 'High' ||
                  item?.severity === 'Medium' ||
                  item?.severity === 'Low'
                    ? item.severity
                    : riskLevel,
              }
        )
      : [];

    const recommendedAction =
      typeof body.recommendedAction === 'string' && body.recommendedAction.trim()
        ? body.recommendedAction.trim().slice(0, 350)
        : classification === 'Safe'
          ? 'No fraud markers detected.'
          : 'Avoid engaging and verify through an official channel.';

    const externalRef = buildDeterministicDedupeRef({
      userId: caller.userId,
      scopeKey: caller.scopeKey,
      channel,
      explicitId:
        typeof body.externalRef === 'string'
          ? body.externalRef
          : typeof body.notificationId === 'string'
            ? body.notificationId
            : undefined,
      sender: senderLabel,
      content: `${threatType}|${rawSnippet}`,
    });

    const saveSummary = persistAndReportMobileDetection({
      caller,
      channel,
      integrationSource: 'android',
      incidentSource:
        channel === 'browser_url'
          ? 'URL Scanner'
          : channel === 'upi'
            ? 'FinShield Secure Pay'
            : 'Message Scanner',
      incidentTitlePrefix: `[Android ${channel.toUpperCase()}]`,
      externalRef,
      senderOrSource: senderLabel,
      subjectOrTarget: threatType,
      rawContent: rawSnippet,
      classification,
      riskLevel,
      riskScore,
      indicators,
      explanation,
      recommendedActions: [recommendedAction],
    });

    let incidentCaseNumber: string | undefined;
    if (
      !saveSummary.deduplicated &&
      (classification === 'Suspicious' || classification === 'High Risk')
    ) {
      const incidentRes = deps.reportConfirmedThreatIncident({
        externalRef,
        title: `[Android ${channel.toUpperCase()}] ${threatType}`,
        source:
          channel === 'browser_url'
            ? 'URL Scanner'
            : channel === 'upi'
              ? 'FinShield Secure Pay'
              : 'Message Scanner',
        riskLevel,
        riskScore,
        summary: `${classification} alert from ${senderLabel} (${caller.deviceLabel}): ${explanation}`,
        rawDataSnippet: redactSensitiveTextForStorage(rawSnippet),
        detectedIndicators: indicators.map(
          (i) => `${i.category}: ${i.flaggedText || i.explanation}`
        ),
        recommendedActions: [recommendedAction],
      });
      incidentCaseNumber = incidentRes.incident.caseNumber;
    }

    return res.status(saveSummary.deduplicated ? 200 : 201).json({
      saved: true,
      deduplicated: saveSummary.deduplicated,
      alertSaved: saveSummary.alertSaved,
      eventId: saveSummary.eventId,
      ...(saveSummary.alertId ? { alertId: saveSummary.alertId } : {}),
      ...(incidentCaseNumber ? { incidentCaseNumber } : {}),
      classification,
      riskLevel,
      riskScore,
      savedAt: saveSummary.detectedAt,
    });
  });

  return router;
}
