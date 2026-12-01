import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createWorker, Worker } from 'tesseract.js';

const execFileAsync = promisify(execFile);
import {
  classifyRiskScore,
  evaluateDeterministicUpiRisk,
  isValidUpiOrMobileTarget,
} from './src/services/securePayRiskLogic';
import { analyzeMessageHeuristically } from './src/services/scamHeuristics';
import { generateRuleBasedCopilotReply } from './src/services/copilotFallback';
import { AppLanguage, normalizeAppLanguage } from './src/i18n/types';
import { helpCenterRouter } from './src/server/helpCenterService';
import { videoLibraryRouter } from './src/server/videoLibraryService';
import { cybercrimeReportRouter } from './src/server/cybercrimeReportService';
import { cybersecurityCasesRouter } from './src/server/cybersecurityCasesService';
import { realTimeProtectionRouter } from './src/server/realTimeProtectionService';
import {
  AndroidIncidentInput,
  AndroidSmsEngineInput,
  createAndroidCompanionRouter,
} from './src/server/androidCompanionService';
import {
  createMobileApiRouter,
  MobileHealthSnapshot,
  MobileTransactionEngineInput,
  MobileTransactionEngineOutcome,
} from './src/server/mobileApiService';
import {
  extractSessionFromRequest,
  requireSession,
  verifyCsrfIfCookieAuth,
} from './src/server/sessionAuth';
import {
  getPaymentRecordRowByProviderOrderId,
  listUserCashfreePaymentRecords,
  PaymentLifecycleStatus,
  paymentsRouter,
  upsertCashfreePaymentRecordInDb,
} from './src/server/paymentService';

import http from 'http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '.env.local'), override: false });

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    } else if ((arg === '--port' || arg === '-p') && i + 1 < args.length) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  }

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const isProd = process.env.NODE_ENV === 'production';

  // In AI Studio dev containers Nginx listens on NGINX_PORT (8080) and proxies to DEFAULT_APP_PORT (3000).
  if (!isProd && nginxPort > 0 && envPort === nginxPort) {
    return Number(process.env.DEFAULT_APP_PORT) || 3000;
  }

  return Number.isInteger(envPort) && envPort > 0 ? envPort : 3000;
}

const app = express();
const PORT = resolveServerPort();
const GEMINI_MODEL = 'gemini-4-hydrogen';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const GROQ_TEXT_MODEL = 'llama-3.3-70b-versatile';
const GROQ_VISION_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';
const GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';
const OPENROUTER_FREE_MODEL = 'meta-llama/llama-3.3-70b-instruct:free';

interface RequestWithRawBody extends Request {
  rawBody?: string;
}

app.use(
  express.json({
    limit: '15mb',
    verify: (req, _res, buf) => {
      (req as RequestWithRawBody).rawBody = buf.toString('utf8');
    },
  })
);

// =============================================================================
// Server-Side Multi-Provider AI Router (Free Tiers + Optional Gemini + Local OCR)
// =============================================================================
let cachedGeminiKey = '';
let cachedGeminiClient: GoogleGenAI | null = null;
let geminiBlockedUntil = 0;
let geminiBlockedMessage = '';

let cachedHealthProbe: {
  fingerprint: string;
  aiAvailable: boolean;
  provider: 'groq' | 'openrouter' | 'gemini' | 'rule-based';
  model: string;
  reason?: string;
  checkedAt: number;
} | null = null;

function getGroqApiKey(): string {
  return process.env.GROQ_API_KEY?.trim() || '';
}

function getOpenRouterApiKey(): string {
  return process.env.OPENROUTER_API_KEY?.trim() || '';
}

function getGeminiApiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() || '';
}

function getProviderFingerprint(): string {
  return `${Boolean(getGroqApiKey())}:${getGroqApiKey().length}|${Boolean(getOpenRouterApiKey())}:${getOpenRouterApiKey().length}|${Boolean(getGeminiApiKey())}:${getGeminiApiKey().length}`;
}

function getGeminiClient(): GoogleGenAI | null {
  const key = getGeminiApiKey();
  if (!key) {
    cachedGeminiKey = '';
    cachedGeminiClient = null;
    return null;
  }
  if (Date.now() < geminiBlockedUntil) {
    return null;
  }
  if (cachedGeminiClient && cachedGeminiKey === key) {
    return cachedGeminiClient;
  }
  try {
    cachedGeminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedGeminiKey = key;
    return cachedGeminiClient;
  } catch {
    cachedGeminiKey = '';
    cachedGeminiClient = null;
    return null;
  }
}

function invalidateAiHealthCache(): void {
  cachedHealthProbe = null;
}

function isGeminiBillingOrPermissionError(error: unknown): boolean {
  const errObj = error as { status?: number; message?: string };
  const msg = String(errObj?.message || '');
  return (
    errObj?.status === 403 ||
    msg.includes('PERMISSION_DENIED') ||
    /free tier is not available|set up billing|upgrade to the paid tier|API_KEY_INVALID/i.test(msg)
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          const timeoutErr: any = new Error(`${label} timed out after ${Math.round(ms / 1000)}s. Please retry.`);
          timeoutErr.code = 'AI_TIMEOUT';
          timeoutErr.status = 504;
          reject(timeoutErr);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseModelJson(rawText: string): any {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    const parseErr: any = new Error('AI response was not valid JSON.');
    parseErr.code = 'INVALID_AI_JSON';
    parseErr.status = 502;
    throw parseErr;
  }
}

interface OpenAiCompatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      >;
}

async function callGroqChat(options: {
  messages: OpenAiCompatMessage[];
  jsonMode?: boolean;
  vision?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; modelName: string }> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    throw Object.assign(new Error('GROQ_API_KEY not configured'), { code: 'NO_KEY' });
  }

  const model = options.vision ? GROQ_VISION_MODEL : GROQ_TEXT_MODEL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: options.messages,
        temperature: 0.2,
        ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err: any = new Error(data?.error?.message || `Groq HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }

    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('Groq returned an empty response');
    }

    return {
      text: content.trim(),
      modelName: options.vision ? 'Groq Llama 4 Scout (Free Tier)' : 'Groq Llama 3.3 70B (Free Tier)',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouterChat(options: {
  messages: OpenAiCompatMessage[];
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; modelName: string }> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    throw Object.assign(new Error('OPENROUTER_API_KEY not configured'), { code: 'NO_KEY' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 22000);

  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-Title': 'FinShield AI',
      },
      body: JSON.stringify({
        model: OPENROUTER_FREE_MODEL,
        messages: options.messages,
        temperature: 0.2,
        ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err: any = new Error(data?.error?.message || `OpenRouter HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }

    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('OpenRouter returned an empty response');
    }

    return {
      text: content.trim(),
      modelName: 'OpenRouter Llama 3.3 70B (Free)',
    };
  } finally {
    clearTimeout(timer);
  }
}

// =============================================================================
// Local Offline OCR Engine (Tesseract.js + @tesseract.js-data/eng)
// =============================================================================
let localOcrWorker: Worker | null = null;
let ocrWorkQueue: Promise<unknown> = Promise.resolve();

function getLocalTessDataPath(): string {
  return path.resolve(__dirname, 'node_modules/@tesseract.js-data/eng/4.0.0');
}

async function recognizeImageTextLocal(base64Data: string): Promise<string> {
  const imageBuffer = Buffer.from(base64Data, 'base64');
  const runTask = async (): Promise<string> => {
    try {
      if (!localOcrWorker) {
        localOcrWorker = await createWorker('eng', 1, {
          langPath: getLocalTessDataPath(),
          gzip: true,
          cacheMethod: 'none',
        });
      }
      const result = await withTimeout(
        localOcrWorker.recognize(imageBuffer),
        20000,
        'Local Tesseract OCR'
      );
      return (result?.data?.text || '').replace(/\r\n/g, '\n').trim();
    } catch (err) {
      if (localOcrWorker) {
        await localOcrWorker.terminate().catch(() => undefined);
        localOcrWorker = null;
      }
      throw err;
    }
  };

  const taskPromise = ocrWorkQueue.then(runTask, runTask);
  ocrWorkQueue = taskPromise.catch(() => undefined);
  return taskPromise;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function normalizeRasterImagePayload(
  imageBase64: unknown,
  mimeType: unknown
): { ok: true; data: string; mimeType: string } | { ok: false; error: string; code: string } {
  if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
    return {
      ok: false,
      error: 'Image base64 payload is required.',
      code: 'INVALID_IMAGE_INPUT',
    };
  }

  const trimmed = imageBase64.trim();
  const dataUrlMatch = trimmed.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/i);
  const detectedDataMime = dataUrlMatch ? dataUrlMatch[1].trim().toLowerCase() : '';
  const rawBase64 = (dataUrlMatch ? dataUrlMatch[2] : trimmed.replace(/^data:[^,]*;base64,/i, '')).replace(
    /\s+/g,
    ''
  );

  const requestedMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  const finalMime = (detectedDataMime || requestedMime || 'image/png').replace('image/jpg', 'image/jpeg');

  if (!ALLOWED_IMAGE_MIME_TYPES.has(finalMime)) {
    return {
      ok: false,
      error: `Unsupported image format "${finalMime}". Please upload a PNG, JPEG, WebP, or GIF image.`,
      code: 'UNSUPPORTED_IMAGE_FORMAT',
    };
  }

  if (!rawBase64 || rawBase64.length > 14 * 1024 * 1024) {
    return {
      ok: false,
      error: 'Image payload is empty or exceeds the 10MB limit.',
      code: 'IMAGE_SIZE_INVALID',
    };
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64)) {
    return {
      ok: false,
      error: 'Image payload is not valid base64 data. Please re-upload the image.',
      code: 'INVALID_IMAGE_ENCODING',
    };
  }

  return { ok: true, data: rawBase64, mimeType: finalMime };
}

function mapGeminiError(error: unknown): { status: number; message: string; code: string } {
  const errObj = error as { status?: number; message?: string; code?: string };
  const rawMessage = errObj?.message || 'Unknown upstream AI error';

  if (errObj?.code === 'AI_TIMEOUT' || errObj?.status === 504) {
    return {
      status: 408,
      message: rawMessage || 'AI service timed out before returning a response. Please retry.',
      code: 'AI_TIMEOUT',
    };
  }
  if (errObj?.code === 'INVALID_AI_JSON') {
    return {
      status: 500,
      message: 'The AI service returned an unreadable response format. Please retry.',
      code: 'INVALID_AI_JSON',
    };
  }
  if (
    rawMessage.includes('API_KEY_INVALID') ||
    /api[_ ]?key[^a-z0-9]+(not valid|invalid|expired|missing)/i.test(rawMessage)
  ) {
    invalidateAiHealthCache();
    return {
      status: 400,
      message: 'The configured API key is invalid. Check Settings > Secrets.',
      code: 'API_KEY_INVALID',
    };
  }
  if (
    rawMessage.includes('Unable to process input audio') ||
    rawMessage.includes('audio data is empty or corrupted')
  ) {
    return {
      status: 400,
      message:
        'The audio clip could not be decoded (empty, silent, or unsupported format). Please record for at least 1 second or upload a valid WAV, MP3, M4A, WebM, or OGG file.',
      code: 'INVALID_AUDIO_DATA',
    };
  }
  if (errObj?.status === 400 || rawMessage.includes('INVALID_ARGUMENT')) {
    return {
      status: 400,
      message: 'The AI service rejected the request format. Please check your input and retry.',
      code: 'INVALID_ARGUMENT',
    };
  }
  if (/free tier is not available|set up billing|upgrade to the paid tier/i.test(rawMessage)) {
    invalidateAiHealthCache();
    return {
      status: 401,
      message:
        'Gemini free tier is unavailable on the attached project; FinShield automatically uses rule-based analysis and local OCR (or free GROQ_API_KEY if configured).',
      code: 'BILLING_REQUIRED',
    };
  }
  if (rawMessage.includes('PERMISSION_DENIED') || errObj?.status === 403) {
    invalidateAiHealthCache();
    return {
      status: 401,
      message: 'Permission denied by upstream AI API.',
      code: 'PERMISSION_DENIED',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || errObj?.status === 429) {
    return {
      status: 429,
      message: 'AI analysis quota exceeded temporarily. Please wait a moment and retry.',
      code: 'RATE_LIMITED',
    };
  }
  if (rawMessage.includes('NOT_FOUND') || errObj?.status === 404) {
    return {
      status: 500,
      message: 'The configured AI model endpoint was not found.',
      code: 'MODEL_NOT_FOUND',
    };
  }

  return {
    status: 500,
    message: 'AI analysis service could not process this request right now.',
    code: 'AI_UPSTREAM_ERROR',
  };
}

function recordGeminiFailure(error: unknown): string {
  const mapped = mapGeminiError(error);
  if (isGeminiBillingOrPermissionError(error)) {
    geminiBlockedUntil = Date.now() + 60000;
    geminiBlockedMessage = mapped.message;
  }
  return mapped.message;
}

// Shared Health & AI readiness probe used by /api/health and /api/mobile/health
async function getAiHealthSnapshot(): Promise<MobileHealthSnapshot> {
  const fingerprint = getProviderFingerprint();
  const now = Date.now();

  if (
    cachedHealthProbe &&
    cachedHealthProbe.fingerprint === fingerprint &&
    now - cachedHealthProbe.checkedAt < (cachedHealthProbe.aiAvailable ? 60000 : 20000)
  ) {
    return {
      status: 'ok',
      aiAvailable: cachedHealthProbe.aiAvailable,
      provider: cachedHealthProbe.provider,
      model: cachedHealthProbe.model,
      ruleBasedReady: true,
      localOcrReady: true,
      ...(cachedHealthProbe.reason ? { reason: cachedHealthProbe.reason } : {}),
      timestamp: new Date().toISOString(),
    };
  }

  const reasons: string[] = [];

  if (getGroqApiKey()) {
    try {
      const probe = await callGroqChat({
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        timeoutMs: 2500,
      });
      cachedHealthProbe = {
        fingerprint,
        aiAvailable: true,
        provider: 'groq',
        model: probe.modelName,
        checkedAt: Date.now(),
      };
      return {
        status: 'ok',
        aiAvailable: true,
        provider: 'groq',
        model: probe.modelName,
        ruleBasedReady: true,
        localOcrReady: true,
        timestamp: new Date().toISOString(),
      };
    } catch (err: any) {
      reasons.push(`Groq probe failed: ${err?.message || 'unreachable'}`);
    }
  }

  if (getOpenRouterApiKey()) {
    try {
      const probe = await callOpenRouterChat({
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        timeoutMs: 2500,
      });
      cachedHealthProbe = {
        fingerprint,
        aiAvailable: true,
        provider: 'openrouter',
        model: probe.modelName,
        checkedAt: Date.now(),
      };
      return {
        status: 'ok',
        aiAvailable: true,
        provider: 'openrouter',
        model: probe.modelName,
        ruleBasedReady: true,
        localOcrReady: true,
        timestamp: new Date().toISOString(),
      };
    } catch (err: any) {
      reasons.push(`OpenRouter probe failed: ${err?.message || 'unreachable'}`);
    }
  }

  const geminiClient = getGeminiClient();
  if (geminiClient) {
    try {
      await withTimeout(
        geminiClient.models.generateContent({
          model: GEMINI_MODEL,
          contents: 'Respond with OK.',
          config: {
            systemInstruction: 'Reply briefly with OK.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        2500,
        'Gemini health probe'
      );
      cachedHealthProbe = {
        fingerprint,
        aiAvailable: true,
        provider: 'gemini',
        model: 'Gemini 4 Hydrogen',
        checkedAt: Date.now(),
      };
      return {
        status: 'ok',
        aiAvailable: true,
        provider: 'gemini',
        model: 'Gemini 4 Hydrogen',
        ruleBasedReady: true,
        localOcrReady: true,
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      reasons.push(recordGeminiFailure(err));
    }
  } else if (getGeminiApiKey() && geminiBlockedMessage) {
    reasons.push(geminiBlockedMessage);
  }

  const fallbackReason =
    reasons[0] ||
    'Running in standalone Rule-Based & Local Tesseract OCR mode (no paid Gemini access required; optionally add a free GROQ_API_KEY in Settings > Secrets).';

  cachedHealthProbe = {
    fingerprint,
    aiAvailable: false,
    provider: 'rule-based',
    model: 'Rule-Based + Local OCR',
    reason: fallbackReason,
    checkedAt: Date.now(),
  };

  return {
    status: 'ok',
    aiAvailable: false,
    provider: 'rule-based',
    model: 'Rule-Based + Local OCR',
    ruleBasedReady: true,
    localOcrReady: true,
    reason: fallbackReason,
    timestamp: new Date().toISOString(),
  };
}

// Health & status endpoint (checks Groq / OpenRouter / Gemini; reports Rule-Based + Local OCR readiness)
app.get('/api/health', async (_req: Request, res: Response) => {
  const snapshot = await getAiHealthSnapshot();
  return res.json(snapshot);
});

function extractRequestLanguage(req?: Request): AppLanguage {
  const bodyLang = (req?.body as any)?.language;
  const queryLang = req?.query?.lang || req?.query?.language;
  const headerLang = req?.headers?.['x-finshield-language'];
  return normalizeAppLanguage(bodyLang || queryLang || headerLang || 'en');
}

function getTargetLanguageDirective(lang: AppLanguage): string {
  if (lang === 'kn') {
    return 'LANGUAGE REQUIREMENT: Write all human-readable prose fields (summary, scamTypeDetected, detectedIndicators[].explanation, recommendedActions, reply, additionalRiskReason, aiSummary, aiWarnings[].title/explanation/category) in natural, clear Kannada script (ಕನ್ನಡ). Keep JSON property keys and exact enum/classification codes ("Safe", "Suspicious", "High Risk", "Low", "Medium", "High", "Critical", and indicator categories) in English.';
  }
  if (lang === 'hi') {
    return 'LANGUAGE REQUIREMENT: Write all human-readable prose fields (summary, scamTypeDetected, detectedIndicators[].explanation, recommendedActions, reply, additionalRiskReason, aiSummary, aiWarnings[].title/explanation/category) in natural, clear Hindi Devanagari script (हिन्दी). Keep JSON property keys and exact enum/classification codes ("Safe", "Suspicious", "High Risk", "Low", "Medium", "High", "Critical", and indicator categories) in English.';
  }
  return 'LANGUAGE REQUIREMENT: Respond in clear English.';
}

function srvMsg(lang: AppLanguage, en: string, kn: string, hi: string): string {
  return lang === 'kn' ? kn : lang === 'hi' ? hi : en;
}

// Helper: execute JSON Scam Analysis across Groq -> OpenRouter -> Gemini -> Rule-Based + Local OCR
async function runAiScamAnalysis(params: {
  trimmedMessage: string;
  channelLabel: string;
  normalizedImage: { data: string; mimeType: string } | null;
  cleanQrPayload: string;
  allowPaidGemini?: boolean;
  language?: AppLanguage;
}): Promise<{ parsed: any; modelName: string } | { fallbackReason: string }> {
  const {
    trimmedMessage,
    channelLabel,
    normalizedImage,
    cleanQrPayload,
    allowPaidGemini = true,
    language = 'en',
  } = params;
  const systemInstruction = `You are FinShield AI, an expert financial fraud and social-engineering security analyst.
Evaluate user-submitted SMS messages, emails, WhatsApp/Telegram chats, payment requests, and images accurately.
${getTargetLanguageDirective(language)}
Return ONLY valid JSON matching this schema:
{
  "classification": "Safe" | "Suspicious" | "High Risk",
  "riskCategory": "Low" | "Medium" | "High" | "Critical",
  "riskScore": number (0-100),
  "scamTypeDetected": string,
  "extractedText": string,
  "summary": string (2-3 clear sentences),
  "suspiciousKeywords": string[],
  "detectedIndicators": [
    {
      "category": "Suspicious Words" | "Urgency Tactics" | "Fake Rewards" | "Impersonation" | "Payment Requests",
      "flaggedText": string,
      "explanation": string,
      "severity": "Low" | "Medium" | "High" | "Critical"
    }
  ],
  "recommendedActions": string[],
  "safeToEngage": boolean
}
Distinguish genuine bank alerts / safe content (riskScore 0-29, Safe) from real scams.`;

  const userTextPrompt = normalizedImage
    ? `Channel context: ${channelLabel}\n${trimmedMessage ? `Additional user text:\n"""\n${trimmedMessage}\n"""\n` : ''}${cleanQrPayload ? `Decoded QR payload:\n"""\n${cleanQrPayload}\n"""\n` : ''}Inspect this image for scam, phishing, fake QR/UPI payment traps, or visual spoofing. Extract visible text into "extractedText".`
    : `Channel context: ${channelLabel}\n${cleanQrPayload ? `Decoded QR payload:\n${cleanQrPayload}\n` : ''}\nSubmitted message:\n"""\n${trimmedMessage}\n"""`;

  const failureNotes: string[] = [];

  // 1. Try Groq Free Tier
  if (getGroqApiKey()) {
    try {
      const contentParts: OpenAiCompatMessage['content'] = normalizedImage
        ? [
            { type: 'text', text: userTextPrompt },
            {
              type: 'image_url',
              image_url: { url: `data:${normalizedImage.mimeType};base64,${normalizedImage.data}` },
            },
          ]
        : userTextPrompt;
      const res = await callGroqChat({
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: contentParts },
        ],
        jsonMode: true,
        vision: Boolean(normalizedImage),
      });
      const parsed = parseModelJson(res.text);
      if (Number.isFinite(Number(parsed?.riskScore))) {
        return { parsed, modelName: res.modelName };
      }
    } catch (err: any) {
      failureNotes.push(`Groq unavailable: ${err?.message || 'error'}`);
    }
  }

  // 2. Try OpenRouter Free Tier (text-only payloads)
  if (!normalizedImage && getOpenRouterApiKey()) {
    try {
      const res = await callOpenRouterChat({
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userTextPrompt },
        ],
        jsonMode: true,
      });
      const parsed = parseModelJson(res.text);
      if (Number.isFinite(Number(parsed?.riskScore))) {
        return { parsed, modelName: res.modelName };
      }
    } catch (err: any) {
      failureNotes.push(`OpenRouter unavailable: ${err?.message || 'error'}`);
    }
  }

  // 3. Optional Gemini if configured, allowed, and not billing-blocked
  const geminiClient = allowPaidGemini ? getGeminiClient() : null;
  if (geminiClient) {
    try {
      const parts: any[] = [];
      if (normalizedImage) {
        parts.push({
          inlineData: { mimeType: normalizedImage.mimeType, data: normalizedImage.data },
        });
      }
      parts.push({ text: userTextPrompt });

      const response = await withTimeout(
        geminiClient.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                classification: { type: Type.STRING, enum: ['Safe', 'Suspicious', 'High Risk'] },
                riskCategory: { type: Type.STRING, enum: ['Low', 'Medium', 'High', 'Critical'] },
                riskScore: { type: Type.INTEGER },
                scamTypeDetected: { type: Type.STRING },
                extractedText: { type: Type.STRING },
                summary: { type: Type.STRING },
                suspiciousKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                detectedIndicators: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: {
                        type: Type.STRING,
                        enum: [
                          'Suspicious Words',
                          'Urgency Tactics',
                          'Fake Rewards',
                          'Impersonation',
                          'Payment Requests',
                        ],
                      },
                      flaggedText: { type: Type.STRING },
                      explanation: { type: Type.STRING },
                      severity: { type: Type.STRING, enum: ['Low', 'Medium', 'High', 'Critical'] },
                    },
                    required: ['category', 'flaggedText', 'explanation', 'severity'],
                  },
                },
                recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
                safeToEngage: { type: Type.BOOLEAN },
              },
              required: [
                'classification',
                'riskCategory',
                'riskScore',
                'scamTypeDetected',
                'summary',
                'suspiciousKeywords',
                'detectedIndicators',
                'recommendedActions',
                'safeToEngage',
              ],
            },
          },
        }),
        22000,
        'AI scam analysis'
      );

      const textOutput = response?.text?.trim();
      if (textOutput) {
        const parsed = parseModelJson(textOutput);
        if (Number.isFinite(Number(parsed?.riskScore))) {
          return { parsed, modelName: 'Gemini 4 Hydrogen' };
        }
      }
    } catch (err) {
      failureNotes.push(recordGeminiFailure(err));
    }
  } else if (getGeminiApiKey() && geminiBlockedMessage) {
    failureNotes.push(geminiBlockedMessage);
  }

  return {
    fallbackReason:
      failureNotes[0] ||
      'No external AI API key active; evaluated locally via FinShield Rule-Based Engine.',
  };
}

// Endpoint: AI Scam Message & Camera/Image Analysis (with Local OCR + Rule-Based Fallback)
app.post('/api/gemini/analyze-scam', async (req: Request, res: Response) => {
  const { messageText, imageBase64, mimeType, contextType, qrPayload } = req.body ?? {};
  const trimmedMessage = typeof messageText === 'string' ? messageText.trim() : '';
  const cleanQrPayload = typeof qrPayload === 'string' ? qrPayload.trim().slice(0, 1000) : '';
  const hasImage = typeof imageBase64 === 'string' && imageBase64.trim().length > 0;

  if (!trimmedMessage && !hasImage && !cleanQrPayload) {
    return res.status(400).json({
      error: 'Please enter a suspicious message or capture/upload an image to analyze.',
      code: 'INVALID_INPUT',
    });
  }

  if (trimmedMessage.length > 10000) {
    return res.status(400).json({
      error: 'Message exceeds the 10,000 character limit. Please shorten the text and retry.',
      code: 'INPUT_TOO_LONG',
    });
  }

  let normalizedImage: { data: string; mimeType: string } | null = null;
  if (hasImage) {
    const imgCheck = normalizeRasterImagePayload(imageBase64, mimeType);
    if (!imgCheck.ok) {
      return res.status(400).json({
        error: imgCheck.error,
        code: imgCheck.code,
      });
    }
    normalizedImage = { data: imgCheck.data, mimeType: imgCheck.mimeType };
  }

  const channelLabel =
    typeof contextType === 'string' && contextType.trim()
      ? contextType.trim().slice(0, 80)
      : hasImage
        ? 'Camera / Image Scam Capture'
        : 'General Financial Message';

  const language = extractRequestLanguage(req);

  const aiAttempt = await runAiScamAnalysis({
    trimmedMessage,
    channelLabel,
    normalizedImage,
    cleanQrPayload,
    language,
  });

  if ('parsed' in aiAttempt) {
    const { parsed, modelName } = aiAttempt;
    const numericScore = Number(parsed?.riskScore);
    const riskScore = Math.max(0, Math.min(100, Math.round(numericScore)));
    const classification: 'Safe' | 'Suspicious' | 'High Risk' =
      riskScore >= 70 ? 'High Risk' : riskScore >= 30 ? 'Suspicious' : 'Safe';
    const riskCategory: 'Low' | 'Medium' | 'High' | 'Critical' =
      riskScore >= 85
        ? 'Critical'
        : riskScore >= 70
          ? 'High'
          : riskScore >= 30
            ? 'Medium'
            : 'Low';
    const extractedText =
      typeof parsed.extractedText === 'string' && parsed.extractedText.trim()
        ? parsed.extractedText.trim()
        : undefined;

    return res.json({
      classification,
      riskCategory,
      riskScore,
      scamTypeDetected:
        typeof parsed.scamTypeDetected === 'string' && parsed.scamTypeDetected.trim()
          ? parsed.scamTypeDetected.trim()
          : classification === 'Safe'
            ? 'Legitimate / Low-Risk Content'
            : 'Suspected Social-Engineering Scam',
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : 'AI security evaluation completed.',
      ...(extractedText ? { extractedText } : {}),
      suspiciousKeywords: Array.isArray(parsed.suspiciousKeywords)
        ? parsed.suspiciousKeywords.filter((k: unknown) => typeof k === 'string' && k.trim().length > 0)
        : [],
      detectedIndicators: Array.isArray(parsed.detectedIndicators) ? parsed.detectedIndicators : [],
      recommendedActions: Array.isArray(parsed.recommendedActions)
        ? parsed.recommendedActions.filter((a: unknown) => typeof a === 'string' && a.trim().length > 0)
        : [],
      safeToEngage: classification === 'Safe',
      aiPowered: true,
      analysisMode: 'ai',
      modelName,
    });
  }

  // Deterministic Local OCR + Rule-Based Fallback
  let ocrExtracted = '';
  if (normalizedImage) {
    try {
      ocrExtracted = await recognizeImageTextLocal(normalizedImage.data);
    } catch (ocrErr) {
      console.warn('Local OCR extraction failed during scam scan:', ocrErr);
    }
  }

  const combinedText = [trimmedMessage, ocrExtracted].filter(Boolean).join('\n').trim();
  if (!combinedText && !cleanQrPayload) {
    return res.status(422).json({
      error:
        language === 'kn'
          ? 'ಈ ಚಿತ್ರದಲ್ಲಿ ಓದಬಹುದಾದ ಪಠ್ಯ ಅಥವಾ QR ಕೋಡ್ ಕಂಡುಬಂದಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'
          : language === 'hi'
            ? 'इस इमेज में पठनीय टेक्स्ट या QR कोड नहीं मिला। कृपया स्पष्ट स्क्रीनशॉट अपलोड करें।'
            : 'Local OCR could not detect readable text or a QR code in this image. Paste any visible message text or upload a clearer screenshot.',
      code: 'NO_READABLE_IMAGE_CONTENT',
    });
  }

  const ruleResult = analyzeMessageHeuristically(combinedText, {
    channel: channelLabel,
    extractedViaOcr: Boolean(normalizedImage && ocrExtracted),
    qrPayload: cleanQrPayload || undefined,
    fallbackReason: aiAttempt.fallbackReason,
    language,
  });

  return res.json({
    ...ruleResult,
    ...(ocrExtracted ? { extractedText: ocrExtracted } : cleanQrPayload ? { extractedText: cleanQrPayload } : {}),
  });
});

// Shared adapter connecting Android & Mobile screening to FinShield's existing AI Scam Detection engine
async function evaluateAndroidScamWithExistingEngine(
  input: AndroidSmsEngineInput,
  allowPaidGemini = false
) {
  const trimmedMessage = input.trimmedMessage.trim();
  const channelLabel = input.channelLabel || 'SMS';

  const aiAttempt = await runAiScamAnalysis({
    trimmedMessage,
    channelLabel,
    normalizedImage: null,
    cleanQrPayload: '',
    allowPaidGemini,
  });

  if ('parsed' in aiAttempt) {
    const { parsed, modelName } = aiAttempt;
    const numericScore = Number(parsed?.riskScore);
    const riskScore = Math.max(0, Math.min(100, Math.round(numericScore)));
    const classification: 'Safe' | 'Suspicious' | 'High Risk' =
      riskScore >= 70 ? 'High Risk' : riskScore >= 30 ? 'Suspicious' : 'Safe';
    const riskCategory: 'Low' | 'Medium' | 'High' | 'Critical' =
      riskScore >= 85
        ? 'Critical'
        : riskScore >= 70
          ? 'High'
          : riskScore >= 30
            ? 'Medium'
            : 'Low';

    return {
      classification,
      riskCategory,
      riskScore,
      scamTypeDetected:
        typeof parsed.scamTypeDetected === 'string' && parsed.scamTypeDetected.trim()
          ? parsed.scamTypeDetected.trim()
          : classification === 'Safe'
            ? 'Legitimate / Low-Risk Content'
            : 'Suspected Social-Engineering Scam',
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : 'AI security evaluation completed.',
      suspiciousKeywords: Array.isArray(parsed.suspiciousKeywords)
        ? parsed.suspiciousKeywords.filter((k: unknown) => typeof k === 'string' && k.trim().length > 0)
        : [],
      detectedIndicators: Array.isArray(parsed.detectedIndicators) ? parsed.detectedIndicators : [],
      recommendedActions: Array.isArray(parsed.recommendedActions)
        ? parsed.recommendedActions.filter((a: unknown) => typeof a === 'string' && a.trim().length > 0)
        : [],
      safeToEngage: classification === 'Safe',
      aiPowered: true,
      analysisMode: 'ai' as const,
      modelName,
      timestamp: new Date().toISOString(),
    };
  }

  return analyzeMessageHeuristically(trimmedMessage, {
    channel: channelLabel,
    fallbackReason: aiAttempt.fallbackReason,
  });
}

// Endpoint: AI Financial Safety Copilot Chat (Free AI + Rule-Based Advisory Fallback)
app.post('/api/gemini/copilot-chat', async (req: Request, res: Response) => {
  const { messages, incidentContext } = req.body ?? {};

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Messages array is required.', code: 'INVALID_INPUT' });
  }

  const sanitized: { role: 'user' | 'model'; text: string }[] = [];
  for (const raw of messages) {
    if (!raw || typeof raw.content !== 'string') continue;
    const text = raw.content.trim();
    if (!text) continue;
    const role: 'user' | 'model' = raw.role === 'assistant' || raw.role === 'model' ? 'model' : 'user';
    if (sanitized.length === 0 && role === 'model') {
      continue;
    }
    const prev = sanitized[sanitized.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n\n${text}`;
    } else {
      sanitized.push({ role, text: text.slice(0, 8000) });
    }
  }

  if (sanitized.length === 0 || sanitized[sanitized.length - 1].role !== 'user') {
    return res.status(400).json({
      error: 'A valid user question is required for AI Copilot.',
      code: 'INVALID_INPUT',
    });
  }

  const language = extractRequestLanguage(req);

  const systemInstruction = `You are FinShield Copilot, an expert financial fraud prevention and cybersecurity advisory assistant built into the FinShield AI platform.
${getTargetLanguageDirective(language)}
You answer natural-language questions and follow-ups about:
- UPI & QR payment safety, collect request scams, reverse-PIN tricks, and merchant verification
- Phishing links, smishing/vishing, malicious APKs, and remote-access tools (AnyDesk/TeamViewer)
- Scam messages (SMS, WhatsApp, Telegram, email), fake police/digital arrest extortion, fake job/investment traps
- Fake websites, lookalike/typosquatted domains, SSL misconceptions, and checkout safety
- Transaction safety, unauthorized debits, card fraud, OTP fraud, call-forwarding/SIM-swap defense
- Financial cybersecurity, account security, 2FA/password hygiene, and reporting fraud (India 1930 / cybercrime.gov.in, bank chargeback desks)
- How to use FinShield AI's security modules (including Help Center).

IMPORTANT COMPLIANCE & CONVERSATION RULES:
- Clearly remember you are an educational and advisory assistant, not a bank or law enforcement authority.
- Never ask users to share confidential credentials (UPI PIN, OTP, CVV, NetBanking passwords).
- Maintain conversation context across follow-up questions.
- When a user's question is vague or unclear, ask 2-3 brief, practical clarifying questions before guessing.
- If money was already sent or stolen, instruct them immediately to call official cybercrime helplines (1930 in India, cybercrime.gov.in, or their local agency) and freeze accounts via their official bank app.
- Be practical, accurate, reassuring, and well-structured with clear bullet points.
${incidentContext ? `\nActive incident context in workspace:\n${JSON.stringify(incidentContext).slice(0, 3000)}` : ''}`;

  const openAiMsgs: OpenAiCompatMessage[] = [
    { role: 'system', content: systemInstruction },
    ...sanitized.map((item) => ({
      role: (item.role === 'model' ? 'assistant' : 'user') as 'assistant' | 'user',
      content: item.text,
    })),
  ];

  const failureNotes: string[] = [];

  if (getGroqApiKey()) {
    try {
      const chatRes = await callGroqChat({ messages: openAiMsgs });
      return res.json({
        reply: chatRes.text,
        aiPowered: true,
        analysisMode: 'ai',
        modelName: chatRes.modelName,
      });
    } catch (err: any) {
      failureNotes.push(`Groq unavailable: ${err?.message || 'error'}`);
    }
  }

  if (getOpenRouterApiKey()) {
    try {
      const chatRes = await callOpenRouterChat({ messages: openAiMsgs });
      return res.json({
        reply: chatRes.text,
        aiPowered: true,
        analysisMode: 'ai',
        modelName: chatRes.modelName,
      });
    } catch (err: any) {
      failureNotes.push(`OpenRouter unavailable: ${err?.message || 'error'}`);
    }
  }

  const geminiClient = getGeminiClient();
  if (geminiClient) {
    try {
      const formattedHistory = sanitized.map((item) => ({
        role: item.role,
        parts: [{ text: item.text }],
      }));
      const response = await withTimeout(
        geminiClient.models.generateContent({
          model: GEMINI_MODEL,
          contents: formattedHistory,
          config: { systemInstruction },
        }),
        22000,
        'AI Copilot response'
      );
      const reply = response.text?.trim();
      if (reply) {
        return res.json({
          reply,
          aiPowered: true,
          analysisMode: 'ai',
          modelName: 'Gemini 4 Hydrogen',
        });
      }
    } catch (err) {
      failureNotes.push(recordGeminiFailure(err));
    }
  } else if (getGeminiApiKey() && geminiBlockedMessage) {
    failureNotes.push(geminiBlockedMessage);
  }

  const fallback = generateRuleBasedCopilotReply(
    sanitized.map((s) => ({ role: s.role, content: s.text })),
    incidentContext,
    language
  );

  return res.json({
    reply: fallback.reply,
    aiPowered: false,
    analysisMode: 'rule-based',
    modelName: fallback.modelName,
    fallbackReason:
      failureNotes[0] || 'Answered by FinShield Rule-Based Advisory Engine (no external AI key required).',
  });
});

// Endpoint: Screenshot & OCR Analysis (Vision AI if active, otherwise Local Tesseract OCR + Rule Engine)
app.post('/api/gemini/analyze-screenshot', async (req: Request, res: Response) => {
  const { imageBase64, mimeType, qrPayload } = req.body ?? {};
  const cleanQrPayload = typeof qrPayload === 'string' ? qrPayload.trim().slice(0, 1000) : '';

  const imgCheck = normalizeRasterImagePayload(imageBase64, mimeType);
  if (!imgCheck.ok) {
    return res.status(400).json({ error: imgCheck.error, code: imgCheck.code });
  }

  const language = extractRequestLanguage(req);

  const visionPrompt = `Analyze this uploaded screenshot containing financial communications, SMS, chat, QR prompt, or payment interface.
${getTargetLanguageDirective(language)}
${cleanQrPayload ? `Detected QR payload: ${cleanQrPayload}\n` : ''}
Return ONLY valid JSON:
{
  "extractedText": string (complete verbatim OCR text from image; empty string if none legible),
  "scamTypeDetected": string ("No Scam Detected" if safe),
  "riskCategory": "Low" | "Medium" | "High" | "Critical",
  "riskScore": number (0-100),
  "summary": string,
  "detectedIndicators": [{ "category": string, "flaggedText": string, "explanation": string, "severity": "Low" | "Medium" | "High" | "Critical" }],
  "recommendedActions": string[]
}`;

  const failureNotes: string[] = [];

  // 1. Try Groq Vision (Free Tier)
  if (getGroqApiKey()) {
    try {
      const visionRes = await callGroqChat({
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: visionPrompt },
              {
                type: 'image_url',
                image_url: { url: `data:${imgCheck.mimeType};base64,${imgCheck.data}` },
              },
            ],
          },
        ],
        jsonMode: true,
        vision: true,
      });
      const parsed = parseModelJson(visionRes.text);
      const numericScore = Number(parsed?.riskScore);
      if (parsed && Number.isFinite(numericScore)) {
        const riskScore = Math.max(0, Math.min(100, Math.round(numericScore)));
        const riskCategory: 'Low' | 'Medium' | 'High' | 'Critical' =
          riskScore >= 85 ? 'Critical' : riskScore >= 70 ? 'High' : riskScore >= 30 ? 'Medium' : 'Low';
        return res.json({
          extractedText: typeof parsed.extractedText === 'string' ? parsed.extractedText.trim() : '',
          scamTypeDetected:
            typeof parsed.scamTypeDetected === 'string' && parsed.scamTypeDetected.trim()
              ? parsed.scamTypeDetected.trim()
              : riskScore >= 30
                ? 'Suspicious Screenshot Content'
                : 'Legitimate / Low-Risk Screenshot',
          riskCategory,
          riskScore,
          summary:
            typeof parsed.summary === 'string' && parsed.summary.trim()
              ? parsed.summary.trim()
              : 'Vision OCR analysis completed.',
          detectedIndicators: Array.isArray(parsed.detectedIndicators) ? parsed.detectedIndicators : [],
          recommendedActions: Array.isArray(parsed.recommendedActions)
            ? parsed.recommendedActions.filter((a: unknown) => typeof a === 'string' && a.trim().length > 0)
            : [],
          aiPowered: true,
          analysisMode: 'ai',
          modelName: visionRes.modelName,
          extractedViaOcr: true,
        });
      }
    } catch (err: any) {
      failureNotes.push(`Groq Vision unavailable: ${err?.message || 'error'}`);
    }
  }

  // 2. Try Optional Gemini Vision
  const geminiClient = getGeminiClient();
  if (geminiClient) {
    try {
      const response = await withTimeout(
        geminiClient.models.generateContent({
          model: GEMINI_MODEL,
          contents: {
            parts: [
              { inlineData: { data: imgCheck.data, mimeType: imgCheck.mimeType } },
              { text: visionPrompt },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                extractedText: { type: Type.STRING },
                scamTypeDetected: { type: Type.STRING },
                riskCategory: { type: Type.STRING, enum: ['Low', 'Medium', 'High', 'Critical'] },
                riskScore: { type: Type.INTEGER },
                summary: { type: Type.STRING },
                detectedIndicators: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      flaggedText: { type: Type.STRING },
                      explanation: { type: Type.STRING },
                      severity: { type: Type.STRING, enum: ['Low', 'Medium', 'High', 'Critical'] },
                    },
                    required: ['category', 'flaggedText', 'explanation', 'severity'],
                  },
                },
                recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'extractedText',
                'scamTypeDetected',
                'riskCategory',
                'riskScore',
                'summary',
                'detectedIndicators',
                'recommendedActions',
              ],
            },
          },
        }),
        25000,
        'Screenshot Vision OCR'
      );

      const textOutput = response?.text?.trim();
      if (textOutput) {
        const parsed = parseModelJson(textOutput);
        const numericScore = Number(parsed?.riskScore);
        if (parsed && Number.isFinite(numericScore)) {
          const riskScore = Math.max(0, Math.min(100, Math.round(numericScore)));
          const riskCategory: 'Low' | 'Medium' | 'High' | 'Critical' =
            riskScore >= 85 ? 'Critical' : riskScore >= 70 ? 'High' : riskScore >= 30 ? 'Medium' : 'Low';
          return res.json({
            extractedText: typeof parsed.extractedText === 'string' ? parsed.extractedText.trim() : '',
            scamTypeDetected:
              typeof parsed.scamTypeDetected === 'string' && parsed.scamTypeDetected.trim()
                ? parsed.scamTypeDetected.trim()
                : riskScore >= 30
                  ? 'Suspicious Screenshot Content'
                  : 'Legitimate / Low-Risk Screenshot',
            riskCategory,
            riskScore,
            summary:
              typeof parsed.summary === 'string' && parsed.summary.trim()
                ? parsed.summary.trim()
                : 'Vision OCR analysis completed.',
            detectedIndicators: Array.isArray(parsed.detectedIndicators) ? parsed.detectedIndicators : [],
            recommendedActions: Array.isArray(parsed.recommendedActions)
              ? parsed.recommendedActions.filter((a: unknown) => typeof a === 'string' && a.trim().length > 0)
              : [],
            aiPowered: true,
            analysisMode: 'ai',
            modelName: 'Gemini 4 Hydrogen',
            extractedViaOcr: true,
          });
        }
      }
    } catch (err) {
      failureNotes.push(recordGeminiFailure(err));
    }
  } else if (getGeminiApiKey() && geminiBlockedMessage) {
    failureNotes.push(geminiBlockedMessage);
  }

  // 3. Independent Local Tesseract OCR + Rule-Based Engine
  let ocrText = '';
  try {
    ocrText = await recognizeImageTextLocal(imgCheck.data);
  } catch (ocrErr: any) {
    return res.status(500).json({
      error: ocrErr?.message || 'Local Tesseract OCR failed to process this image.',
      code: 'LOCAL_OCR_ERROR',
    });
  }

  const finalText = ocrText || cleanQrPayload;
  if (!finalText) {
    return res.json({
      extractedText: '',
      scamTypeDetected:
        language === 'kn'
          ? 'ಓದಬಹುದಾದ ಪಠ್ಯ ಪತ್ತೆಯಾಗಿಲ್ಲ'
          : language === 'hi'
            ? 'कोई पठनीय टेक्स्ट नहीं मिला'
            : 'No Readable Text Detected',
      riskCategory: 'Low',
      riskScore: 10,
      summary:
        language === 'kn'
          ? 'ಸ್ಥಳೀಯ OCR ಈ ಚಿತ್ರದಲ್ಲಿ ಸ್ಪಷ್ಟ ಪಠ್ಯ ಅಥವಾ QR ಕೋಡ್ ಅನ್ನು ಕಂಡುಹಿಡಿಯಲಿಲ್ಲ. ಬಲಭಾಗದಲ್ಲಿ ಪಠ್ಯವನ್ನು ನಮೂದಿಸಿ ಪರಿಶೀಲಿಸಿ.'
          : language === 'hi'
            ? 'स्थानीय OCR को इस इमेज में पठनीय टेक्स्ट या QR कोड नहीं मिला। आप दाईं ओर टेक्स्ट टाइप करके स्कैन कर सकते हैं।'
            : 'Local Tesseract OCR did not detect legible text or a QR code in this image. You can type or edit the text manually on the right and click "Scan Extracted Text".',
      detectedIndicators: [],
      recommendedActions: [
        language === 'kn'
          ? 'SMS, WhatsApp ಚಾಟ್ ಅಥವಾ ಪಾವತಿ ವಿನಂತಿಯ ಸ್ಪಷ್ಟವಾದ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'
          : language === 'hi'
            ? 'SMS, WhatsApp चैट या भुगतान अनुरोध का स्पष्ट स्क्रीनशॉट अपलोड करें।'
            : 'Upload a sharper, cropped screenshot of the SMS, WhatsApp chat, or payment request.',
      ],
      aiPowered: false,
      analysisMode: 'rule-based',
      modelName: 'Tesseract Local OCR + Rule-Based Engine',
      fallbackReason: failureNotes[0] || 'Processed locally via Tesseract OCR without external AI API.',
      extractedViaOcr: true,
    });
  }

  const heuristic = analyzeMessageHeuristically(ocrText || cleanQrPayload, {
    channel: 'Screenshot OCR',
    extractedViaOcr: Boolean(ocrText),
    qrPayload: ocrText && cleanQrPayload ? cleanQrPayload : undefined,
    fallbackReason: failureNotes[0] || 'Processed locally via Tesseract OCR + Rule-Based Engine.',
    language,
  });

  return res.json({
    extractedText: finalText,
    scamTypeDetected: heuristic.scamTypeDetected,
    riskCategory: heuristic.riskCategory,
    riskScore: heuristic.riskScore,
    summary: heuristic.summary,
    detectedIndicators: heuristic.detectedIndicators,
    recommendedActions: heuristic.recommendedActions,
    aiPowered: false,
    analysisMode: 'rule-based',
    modelName: 'Tesseract Local OCR + Rule-Based Engine',
    fallbackReason: heuristic.fallbackReason,
    extractedViaOcr: true,
  });
});

// Endpoint: Audio Transcription (Groq Whisper Free Tier -> optional Gemini -> honest error)
const AUDIO_MIME_ALIASES: Record<string, string> = {
  'audio/webm': 'audio/webm',
  'video/webm': 'audio/webm',
  'audio/mp4': 'audio/mp4',
  'video/mp4': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/mpeg': 'audio/mp3',
  'audio/mp3': 'audio/mp3',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/ogg': 'audio/ogg',
  'audio/opus': 'audio/ogg',
  'application/ogg': 'audio/ogg',
  'audio/aac': 'audio/aac',
  'audio/x-aac': 'audio/aac',
  'audio/flac': 'audio/flac',
  'audio/x-flac': 'audio/flac',
};

function detectAudioContainer(buffer: Buffer): {
  detectedMime: string | null;
  emptyOrCorruptedReason?: string;
} {
  if (buffer.length < 128) {
    return {
      detectedMime: null,
      emptyOrCorruptedReason: 'Audio recording is too short or empty. Please record for at least 1 second.',
    };
  }

  let nonZeroFound = false;
  const sampleCheckLimit = Math.min(buffer.length, 4096);
  for (let i = 0; i < sampleCheckLimit; i++) {
    if (buffer[i] !== 0) {
      nonZeroFound = true;
      break;
    }
  }
  if (!nonZeroFound && buffer.every((b) => b === 0)) {
    return {
      detectedMime: null,
      emptyOrCorruptedReason: 'Audio payload contains only empty bytes.',
    };
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    if (buffer.length <= 44) {
      return {
        detectedMime: 'audio/wav',
        emptyOrCorruptedReason: 'WAV audio file contains no audio samples.',
      };
    }
    return { detectedMime: 'audio/wav' };
  }

  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    const clusterMarker = Buffer.from([0x1f, 0x43, 0xb6, 0x75]);
    if (!buffer.includes(clusterMarker)) {
      return {
        detectedMime: 'audio/webm',
        emptyOrCorruptedReason:
          'Microphone recording contains no audio frames. Ensure your microphone is unmuted and speak for at least 1 second.',
      };
    }
    return { detectedMime: 'audio/webm' };
  }

  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return { detectedMime: 'audio/ogg' };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'fLaC') {
    return { detectedMime: 'audio/flac' };
  }
  if (buffer.length >= 8 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { detectedMime: 'audio/mp4' };
  }
  if (buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return { detectedMime: 'audio/mp3' };
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0) {
    return { detectedMime: 'audio/aac' };
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    return { detectedMime: 'audio/mp3' };
  }

  return { detectedMime: null };
}

function extensionForAudioMime(mime: string): string {
  switch (mime) {
    case 'audio/wav':
      return 'wav';
    case 'audio/mp3':
      return 'mp3';
    case 'audio/mp4':
      return 'm4a';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/flac':
      return 'flac';
    case 'audio/aac':
      return 'aac';
    default:
      return 'webm';
  }
}

// =============================================================================
// Local Open-Source Whisper Speech-to-Text Engine (ffmpeg + @huggingface/transformers)
// =============================================================================
const LOCAL_WHISPER_MODEL = 'Xenova/whisper-tiny';
let localWhisperPipelinePromise: Promise<any> | null = null;
let whisperWorkQueue: Promise<unknown> = Promise.resolve();

async function getLocalWhisperPipeline(): Promise<any> {
  if (!localWhisperPipelinePromise) {
    localWhisperPipelinePromise = (async () => {
      const { pipeline } = await import('@huggingface/transformers');
      return pipeline('automatic-speech-recognition', LOCAL_WHISPER_MODEL, {
        dtype: 'q8',
      });
    })().catch((err) => {
      localWhisperPipelinePromise = null;
      throw err;
    });
  }
  return localWhisperPipelinePromise;
}

function isWhisperSilenceArtifact(text: string): boolean {
  const cleaned = text.trim().toLowerCase();
  if (!cleaned) return true;
  if (/^(\[.*?\]|\(.*?\)|\.|,|-|_|\s)+$/.test(cleaned)) return true;
  if (
    /^(blank_audio|silence|music|applause|laughter|inaudible|no speech)$/i.test(
      cleaned.replace(/[\[\]()]/g, '').trim()
    )
  ) {
    return true;
  }
  return false;
}

async function decodeAudioToMono16kFloat32(
  audioBuffer: Buffer,
  normalizedMimeType: string
): Promise<Float32Array> {
  const ext = extensionForAudioMime(normalizedMimeType);
  const tmpFile = path.join(
    os.tmpdir(),
    `finshield-audio-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`
  );
  try {
    await fs.promises.writeFile(tmpFile, audioBuffer);
    const { stdout } = await execFileAsync(
      'ffmpeg',
      ['-nostdin', '-v', 'error', '-i', tmpFile, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'],
      {
        encoding: 'buffer',
        maxBuffer: 48 * 1024 * 1024,
        timeout: 25000,
      }
    );
    const pcmBuf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
    const alignedSamples = Math.floor(pcmBuf.byteLength / 4);
    if (alignedSamples < 1600) {
      return new Float32Array(0);
    }
    const alignedCopy = Buffer.allocUnsafe(alignedSamples * 4);
    pcmBuf.copy(alignedCopy, 0, 0, alignedSamples * 4);
    return new Float32Array(alignedCopy.buffer, alignedCopy.byteOffset, alignedSamples);
  } finally {
    await fs.promises.unlink(tmpFile).catch(() => undefined);
  }
}

async function transcribeAudioLocallyWithWhisper(
  audioBuffer: Buffer,
  normalizedMimeType: string,
  language: AppLanguage
): Promise<{ status: 'ok'; transcript: string } | { status: 'silent' }> {
  const samples = await decodeAudioToMono16kFloat32(audioBuffer, normalizedMimeType);
  if (samples.length < 3200) {
    return { status: 'silent' };
  }

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
    sumSq += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSq / samples.length);
  if (rms < 0.0012 && peak < 0.007) {
    return { status: 'silent' };
  }

  const runTask = async (): Promise<string> => {
    const asr = await getLocalWhisperPipeline();
    const whisperLang =
      language === 'hi' ? 'hindi' : language === 'kn' ? 'kannada' : 'english';
    const result = await withTimeout(
      asr(samples, {
        language: whisperLang,
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
      }),
      45000,
      'Local Whisper transcription'
    );
    const rawText = Array.isArray(result)
      ? result.map((r: any) => r?.text || '').join(' ')
      : String((result as { text?: string } | null)?.text || '');
    return rawText.replace(/\s+/g, ' ').trim();
  };

  const queued = whisperWorkQueue.then(runTask, runTask);
  whisperWorkQueue = queued.catch(() => undefined);
  const transcript = await queued;

  if (!transcript || isWhisperSilenceArtifact(transcript)) {
    return { status: 'silent' };
  }
  return { status: 'ok', transcript };
}

function localizeAudioError(
  language: AppLanguage,
  enText: string,
  knText: string,
  hiText: string
): string {
  return language === 'kn' ? knText : language === 'hi' ? hiText : enText;
}

app.post('/api/gemini/transcribe-audio', async (req: Request, res: Response) => {
  const { audioBase64, mimeType } = req.body ?? {};
  const language = extractRequestLanguage(req);

  if (!audioBase64 || typeof audioBase64 !== 'string' || !audioBase64.trim()) {
    return res.status(400).json({
      error: localizeAudioError(
        language,
        'Audio recording data is required for transcription.',
        'ಪ್ರತಿಲೇಖನಕ್ಕಾಗಿ ಆಡಿಯೋ ಫೈಲ್ ಅಥವಾ ರೆಕಾರ್ಡಿಂಗ್ ಡೇಟಾ ಅಗತ್ಯವಿದೆ.',
        'ट्रांसक्रिप्शन के लिए ऑडियो फ़ाइल या रिकॉर्डिंग डेटा आवश्यक है।'
      ),
      code: 'INVALID_AUDIO_INPUT',
    });
  }

  const cleanBase64 = audioBase64
    .trim()
    .replace(/^data:[^,]*;base64,/i, '')
    .replace(/\s+/g, '');

  if (!cleanBase64 || cleanBase64.length > 14 * 1024 * 1024) {
    return res.status(400).json({
      error: localizeAudioError(
        language,
        'Audio clip is empty or exceeds the maximum supported 10 MB size limit.',
        'ಆಡಿಯೋ ಕ್ಲಿಪ್ ಖಾಲಿಯಾಗಿದೆ ಅಥವಾ ಗರಿಷ್ಠ 10 MB ಮಿತಿಯನ್ನು ಮೀರಿದೆ.',
        'ऑडियो क्लिप खाली है या अधिकतम 10 MB सीमा से अधिक है।'
      ),
      code: 'AUDIO_SIZE_INVALID',
    });
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return res.status(400).json({
      error: localizeAudioError(
        language,
        'Audio payload encoding is invalid or corrupted. Please upload or record the audio again.',
        'ಆಡಿಯೋ ಡೇಟಾ ದೋಷಪೂರಿತವಾಗಿದೆ. ದಯವಿಟ್ಟು ಆಡಿಯೋವನ್ನು ಮತ್ತೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ರೆಕಾರ್ಡ್ ಮಾಡಿ.',
        'ऑडियो डेटा अमान्य या दूषित है। कृपया ऑडियो को फिर से अपलोड या रिकॉर्ड करें।'
      ),
      code: 'INVALID_AUDIO_ENCODING',
    });
  }

  const audioBuffer = Buffer.from(cleanBase64, 'base64');
  const containerCheck = detectAudioContainer(audioBuffer);
  if (containerCheck.emptyOrCorruptedReason) {
    return res.status(400).json({
      error: localizeAudioError(
        language,
        containerCheck.emptyOrCorruptedReason,
        'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಆಡಿಯೋ ಫೈಲ್ ಖಾಲಿಯಾಗಿದೆ ಅಥವಾ ಮಾನ್ಯ ಆಡಿಯೋ ಫ್ರೇಮ್‌ಗಳನ್ನು ಹೊಂದಿಲ್ಲ.',
        'अपलोड की गई ऑडियो फ़ाइल खाली है या इसमें मान्य ऑडियो फ़्रेम नहीं हैं।'
      ),
      code: 'INVALID_AUDIO_DATA',
    });
  }

  const rawMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  const aliasedMime = AUDIO_MIME_ALIASES[rawMime];
  if (rawMime && rawMime !== 'application/octet-stream' && !aliasedMime) {
    return res.status(400).json({
      error: localizeAudioError(
        language,
        'Unsupported or unrecognized audio format. Please upload MP3, WAV, M4A, WebM, OGG, AAC, or FLAC audio.',
        'ಬೆಂಬಲಿತವಲ್ಲದ ಆಡಿಯೋ ಸ್ವರೂಪ. ದಯವಿಟ್ಟು MP3, WAV, M4A, WebM, OGG, AAC ಅಥವಾ FLAC ಆಡಿಯೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
        'असमर्थित ऑडियो प्रारूप। कृपया MP3, WAV, M4A, WebM, OGG, AAC या FLAC ऑडियो अपलोड करें।'
      ),
      code: 'UNSUPPORTED_AUDIO_FORMAT',
    });
  }
  const normalizedMimeType = containerCheck.detectedMime || aliasedMime;

  if (!normalizedMimeType) {
    return res.status(400).json({
      error: localizeAudioError(
        language,
        'Unsupported or unrecognized audio format. Please upload MP3, WAV, M4A, WebM, OGG, AAC, or FLAC audio.',
        'ಬೆಂಬಲಿತವಲ್ಲದ ಆಡಿಯೋ ಸ್ವರೂಪ. ದಯವಿಟ್ಟು MP3, WAV, M4A, WebM, OGG, AAC ಅಥವಾ FLAC ಆಡಿಯೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
        'असमर्थित ऑडियो प्रारूप। कृपया MP3, WAV, M4A, WebM, OGG, AAC या FLAC ऑडियो अपलोड करें।'
      ),
      code: 'UNSUPPORTED_AUDIO_FORMAT',
    });
  }

  const failureNotes: string[] = [];

  // 1. Try Groq Whisper Free Tier (if configured)
  if (getGroqApiKey()) {
    try {
      const form = new FormData();
      const audioUint8 = new Uint8Array(audioBuffer);
      form.append(
        'file',
        new Blob([audioUint8], { type: normalizedMimeType }),
        `recording.${extensionForAudioMime(normalizedMimeType)}`
      );
      form.append('model', GROQ_WHISPER_MODEL);
      form.append('response_format', 'json');

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${getGroqApiKey()}` },
          body: form,
          signal: controller.signal,
        });
        const groqJson: any = await groqRes.json().catch(() => ({}));
        if (!groqRes.ok) {
          throw new Error(groqJson?.error?.message || `Groq Whisper HTTP ${groqRes.status}`);
        }
        const transcript = String(groqJson?.text || '').trim();
        if (!transcript) {
          return res.status(422).json({
            error: localizeAudioError(
              language,
              'No clear speech was detected in the audio clip. Please upload a clearer recording.',
              'ಆಡಿಯೋ ಕ್ಲಿಪ್‌ನಲ್ಲಿ ಸ್ಪಷ್ಟ ಮಾತು ಪತ್ತೆಯಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟವಾದ ರೆಕಾರ್ಡಿಂಗ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
              'ऑडियो क्लिप में कोई स्पष्ट आवाज़ नहीं मिली। कृपया स्पष्ट रिकॉर्डिंग अपलोड करें।'
            ),
            code: 'EMPTY_TRANSCRIPT',
          });
        }
        return res.json({
          transcript,
          aiPowered: true,
          modelName: 'Groq Whisper Large v3 Turbo',
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err: any) {
      failureNotes.push(`Groq Whisper unavailable: ${err?.message || 'error'}`);
    }
  }

  // 2. Try Optional Gemini Transcribe if configured
  const geminiClient = getGeminiClient();
  if (geminiClient) {
    try {
      const response = await withTimeout(
        geminiClient.models.generateContent({
          model: TRANSCRIBE_MODEL,
          contents: {
            parts: [
              { inlineData: { mimeType: normalizedMimeType, data: cleanBase64 } },
              {
                text: 'Transcribe the spoken audio accurately into plain text. Return only the verbatim transcript without extra commentary.',
              },
            ],
          },
        }),
        25000,
        'Audio transcription'
      );

      const transcript = response.text?.trim() || '';
      if (!transcript) {
        return res.status(422).json({
          error: localizeAudioError(
            language,
            'No clear speech was detected in the audio clip. Please upload a clearer recording.',
            'ಆಡಿಯೋ ಕ್ಲಿಪ್‌ನಲ್ಲಿ ಸ್ಪಷ್ಟ ಮಾತು ಪತ್ತೆಯಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟವಾದ ರೆಕಾರ್ಡಿಂಗ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
            'ऑडियो क्लिप में कोई स्पष्ट आवाज़ नहीं मिली। कृपया स्पष्ट रिकॉर्डिंग अपलोड करें।'
          ),
          code: 'EMPTY_TRANSCRIPT',
        });
      }

      return res.json({
        transcript,
        aiPowered: true,
        modelName: TRANSCRIBE_MODEL,
      });
    } catch (err) {
      failureNotes.push(recordGeminiFailure(err));
    }
  } else if (getGeminiApiKey() && geminiBlockedMessage) {
    failureNotes.push(geminiBlockedMessage);
  }

  // 3. Free Local Open-Source Whisper + ffmpeg Fallback (no paid keys required)
  try {
    const localResult = await transcribeAudioLocallyWithWhisper(
      audioBuffer,
      normalizedMimeType,
      language
    );
    if (localResult.status === 'silent') {
      return res.status(422).json({
        error: localizeAudioError(
          language,
          'No clear spoken speech was detected in this audio clip (clip appears silent or too short).',
          'ಈ ಆಡಿಯೋ ಕ್ಲಿಪ್‌ನಲ್ಲಿ ಸ್ಪಷ್ಟ ಮಾತು ಕಂಡುಬಂದಿಲ್ಲ (ಕ್ಲಿಪ್ ಮೌನವಾಗಿದೆ ಅಥವಾ ತುಂಬಾ ಚಿಕ್ಕದಾಗಿದೆ).',
          'इस ऑडियो क्लिप में कोई स्पष्ट बातचीत नहीं मिली (क्लिप मौन या बहुत छोटी है)।'
        ),
        code: 'EMPTY_TRANSCRIPT',
      });
    }

    return res.json({
      transcript: localResult.transcript,
      aiPowered: true,
      modelName: 'Local Whisper Speech-to-Text (Open-Source)',
    });
  } catch (err: any) {
    const errMsg = String(err?.message || 'Local audio decode error');
    const isCorruptMedia = /Invalid data found|moov atom not found|could not find codec|Output file is empty|Failed to read frame size|Invalid argument|End of file|Error opening input|Header missing|Packet corrupt|does not contain any stream/i.test(
      errMsg
    );
    if (isCorruptMedia) {
      return res.status(400).json({
        error: localizeAudioError(
          language,
          'The uploaded audio file appears corrupted or unreadable. Please upload a valid MP3, WAV, M4A, WebM, OGG, AAC, or FLAC file.',
          'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಆಡಿಯೋ ಫೈಲ್ ದೋಷಪೂರಿತವಾಗಿದೆ ಅಥವಾ ಓದಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ MP3, WAV, M4A, WebM, OGG, AAC ಅಥವಾ FLAC ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'अपलोड की गई ऑडियो फ़ाइल दूषित या अपठनीय है। कृपया मान्य MP3, WAV, M4A, WebM, OGG, AAC या FLAC फ़ाइल अपलोड करें।'
        ),
        code: 'CORRUPTED_AUDIO_FILE',
      });
    }
    failureNotes.push(`Local Whisper error: ${errMsg}`);
  }

  return res.status(500).json({
    error: localizeAudioError(
      language,
      'Unable to transcribe this audio clip right now. Please retry with a valid MP3, WAV, or M4A recording.',
      'ಈ ಆಡಿಯೋ ಕ್ಲಿಪ್ ಅನ್ನು ಇದೀಗ ಪ್ರತಿಲೇಖನ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ MP3, WAV ಅಥವಾ M4A ರೆಕಾರ್ಡಿಂಗ್‌ನೊಂದಿಗೆ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
      'अभी इस ऑडियो क्लिप को ट्रांसक्राइब नहीं किया जा सका। कृपया मान्य MP3, WAV या M4A रिकॉर्डिंग के साथ पुनः प्रयास करें।'
    ),
    code: 'TRANSCRIPTION_FAILED',
    details: failureNotes[failureNotes.length - 1],
  });
});

async function evaluateUpiPaymentWithExistingEngine(
  input: MobileTransactionEngineInput & { localDatabaseMatch?: any; language?: AppLanguage }
) {
  const {
    upiId,
    preferredPspHandle,
    recipientName,
    amount,
    transactionNote,
    transactionRef,
    qrMode,
    qrSource,
    localDatabaseMatch,
  } = input;
  const language: AppLanguage = normalizeAppLanguage(input.language);

  const cleanTr =
    typeof transactionRef === 'string'
      ? transactionRef.trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 35)
      : '';

  const deterministic = evaluateDeterministicUpiRisk(
    {
      upiId: typeof upiId === 'string' ? upiId : '',
      preferredPspHandle: typeof preferredPspHandle === 'string' ? preferredPspHandle : undefined,
      recipientName: typeof recipientName === 'string' ? recipientName.slice(0, 100) : undefined,
      amount: Number(amount),
      transactionNote: typeof transactionNote === 'string' ? transactionNote.slice(0, 140) : undefined,
      transactionRef: cleanTr || undefined,
      qrMode: typeof qrMode === 'string' ? qrMode.slice(0, 20) : undefined,
      qrSource: typeof qrSource === 'string' ? qrSource.slice(0, 20) : 'manual',
      reportedDbMatch:
        localDatabaseMatch && typeof localDatabaseMatch === 'object'
          ? localDatabaseMatch
          : null,
    },
    language
  );

  if (!deterministic.valid) {
    return {
      ok: false as const,
      status: 400,
      error: deterministic.validationError || 'Invalid UPI payment input.',
      code:
        deterministic.pspHandle === '' && !isValidUpiOrMobileTarget(String(upiId || '').trim())
          ? 'INVALID_UPI_ID'
          : 'INVALID_PAYMENT_INPUT',
    };
  }

  const cleanUpiId = deterministic.cleanUpiId;
  const effectiveVpa = deterministic.effectiveVpa;
  const cleanRecipientName =
    typeof recipientName === 'string' ? recipientName.trim().slice(0, 100) : '';
  const cleanNote =
    typeof transactionNote === 'string' ? transactionNote.trim().slice(0, 140) : '';
  const cleanMode = typeof qrMode === 'string' ? qrMode.trim().slice(0, 20) : '';
  const numericAmount = Number(amount);

  const systemInstruction = `You are FinShield Secure Pay AI, a cautious financial payment risk analyst for Indian UPI payments.
${getTargetLanguageDirective(language)}
Inspect the deterministic findings and payment context, and return ONLY valid JSON:
{
  "additionalContextualRiskPoints": integer (0 to 25),
  "additionalRiskReason": string,
  "summary": string (2-3 concise sentences separating verified syntax/database facts from unverified recipient identity),
  "aiWarnings": [{ "category": string, "title": string, "explanation": string, "severity": "Low" | "Medium" | "High" | "Critical" }],
  "recommendedActions": string[]
}
STRICT TRUTHFULNESS RULES:
- NEVER describe an unverified UPI ID as "verified", "bank-verified", "NPCI-verified", or "guaranteed safe".
- NEVER treat zero prior fraud reports as proof that a UPI ID is safe.
- NEVER invent bank account ownership, NPCI directory verification, or past transaction history.`;

  const contextPayload = JSON.stringify({
    upiId: cleanUpiId,
    inputType: deterministic.inputType,
    effectiveVpa,
    pspHandle: deterministic.pspHandle,
    inStaticNpciHandleList: deterministic.knownNpciHandleListMatch,
    recipientName: cleanRecipientName || '(Not provided)',
    amountInr: numericAmount,
    transactionNote: cleanNote || '(None)',
    transactionRef: cleanTr || '(None)',
    qrMode: cleanMode || '(None)',
    inputSource: qrSource || 'manual',
    fraudDatabaseMatch: deterministic.databaseMatch,
    deterministicScore: deterministic.deterministicScore,
    deterministicBreakdown: deterministic.scoreBreakdown,
  });

  let parsed: any = null;
  let aiModelUsed = '';
  const failureNotes: string[] = [];

  if (getGroqApiKey()) {
    try {
      const groqRes = await callGroqChat({
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: contextPayload },
        ],
        jsonMode: true,
      });
      const candidate = parseModelJson(groqRes.text);
      if (candidate && typeof candidate.summary === 'string') {
        parsed = candidate;
        aiModelUsed = groqRes.modelName;
      }
    } catch (err: any) {
      failureNotes.push(`Groq unavailable: ${err?.message || 'error'}`);
    }
  }

  if (!parsed && getOpenRouterApiKey()) {
    try {
      const orRes = await callOpenRouterChat({
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: contextPayload },
        ],
        jsonMode: true,
      });
      const candidate = parseModelJson(orRes.text);
      if (candidate && typeof candidate.summary === 'string') {
        parsed = candidate;
        aiModelUsed = orRes.modelName;
      }
    } catch (err: any) {
      failureNotes.push(`OpenRouter unavailable: ${err?.message || 'error'}`);
    }
  }

  if (!parsed) {
    const geminiClient = getGeminiClient();
    if (geminiClient) {
      try {
        const response = await withTimeout(
          geminiClient.models.generateContent({
            model: GEMINI_MODEL,
            contents: contextPayload,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  additionalContextualRiskPoints: { type: Type.INTEGER },
                  additionalRiskReason: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  aiWarnings: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        category: { type: Type.STRING },
                        title: { type: Type.STRING },
                        explanation: { type: Type.STRING },
                        severity: { type: Type.STRING, enum: ['Low', 'Medium', 'High', 'Critical'] },
                      },
                      required: ['category', 'title', 'explanation', 'severity'],
                    },
                  },
                  recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  'additionalContextualRiskPoints',
                  'additionalRiskReason',
                  'summary',
                  'aiWarnings',
                  'recommendedActions',
                ],
              },
            },
          }),
          22000,
          'AI payment risk analysis'
        );
        const textOutput = response.text?.trim();
        if (textOutput) {
          const candidate = parseModelJson(textOutput);
          if (candidate && typeof candidate.summary === 'string') {
            parsed = candidate;
            aiModelUsed = 'Gemini 4 Hydrogen';
          }
        }
      } catch (err) {
        failureNotes.push(recordGeminiFailure(err));
      }
    } else if (getGeminiApiKey() && geminiBlockedMessage) {
      failureNotes.push(geminiBlockedMessage);
    }
  }

  if (parsed) {
    const rawAiDelta = Number(parsed.additionalContextualRiskPoints);
    const maxPossibleAddition = Math.max(0, 100 - deterministic.deterministicScore);
    const aiDelta = Number.isFinite(rawAiDelta)
      ? Math.max(0, Math.min(25, maxPossibleAddition, Math.round(rawAiDelta)))
      : 0;

    const scoreBreakdown = [...deterministic.scoreBreakdown];
    if (aiDelta > 0) {
      scoreBreakdown.push({
        factor:
          language === 'kn'
            ? 'AI ಸಂದರ್ಭೋಚಿತ ಅಪಾಯ ಮೌಲ್ಯಮಾಪನ'
            : language === 'hi'
              ? 'AI प्रासंगिक जोखिम मूल्यांकन'
              : 'AI Contextual Risk Assessment',
        points: aiDelta,
        reason:
          typeof parsed.additionalRiskReason === 'string' && parsed.additionalRiskReason.trim()
            ? parsed.additionalRiskReason.trim()
            : language === 'kn'
              ? 'AI ಮೌಲ್ಯಮಾಪನದಿಂದ ಹೆಚ್ಚುವರಿ ವಂಚನೆ ಮಾದರಿ ಅಪಾಯ ಪತ್ತೆಯಾಗಿದೆ.'
              : language === 'hi'
                ? 'AI मूल्यांकन द्वारा अतिरिक्त संदिग्ध पैटर्न जोखिम पहचाना गया।'
                : 'Additional contextual fraud pattern risk identified by AI assessment.',
        source: 'AI Risk Estimate',
      });
    }

    const finalScore = Math.max(0, Math.min(100, deterministic.deterministicScore + aiDelta));
    const { verdict, riskCategory } = classifyRiskScore(finalScore);
    const paymentBlocked = deterministic.paymentBlocked || verdict === 'High Risk';

    const aiWarnings = Array.isArray(parsed.aiWarnings)
      ? parsed.aiWarnings.map((w: any) => ({
          category: String(
            w.category ||
              srvMsg(language, 'AI Pattern Assessment', 'AI ಮಾದರಿ ಮೌಲ್ಯಮಾಪನ', 'AI पैटर्न मूल्यांकन')
          ),
          title: String(
            w.title ||
              srvMsg(language, 'AI Payment Risk Note', 'AI ಪಾವತಿ ಅಪಾಯ ಸೂಚನೆ', 'AI भुगतान जोखिम नोट')
          ),
          explanation: String(w.explanation || ''),
          severity: (
            w.severity === 'Critical' || w.severity === 'High' || w.severity === 'Medium'
              ? w.severity
              : 'Low'
          ) as 'Low' | 'Medium' | 'High' | 'Critical',
          evidenceSource: 'AI Risk Estimate' as const,
        }))
      : [];

    return {
      ok: true as const,
      payload: {
        upiId: cleanUpiId,
        effectiveVpa,
        inputType: deterministic.inputType,
        recipientName: cleanRecipientName || undefined,
        amount: numericAmount,
        transactionNote: cleanNote || undefined,
        transactionRef: cleanTr || undefined,
        riskScore: finalScore,
        riskCategory,
        verdict,
        paymentBlocked,
        databaseMatch: deterministic.databaseMatch,
        verifiedFacts: deterministic.verifiedInformation,
        verifiedInformation: deterministic.verifiedInformation,
        unverifiedInformation: deterministic.unverifiedInformation,
        scoreBreakdown,
        warnings: [...deterministic.warnings, ...aiWarnings],
        aiSummary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : srvMsg(
                language,
                `Assigned risk score ${finalScore}/100 based on ${scoreBreakdown.length} deterministic and AI factors.`,
                `${scoreBreakdown.length} ನಿಯಮ ಮತ್ತು AI ಅಂಶಗಳ ಆಧಾರದ ಮೇಲೆ ${finalScore}/100 ಅಪಾಯ ಅಂಕವನ್ನು ನೀಡಲಾಗಿದೆ.`,
                `${scoreBreakdown.length} नियम और AI कारकों के आधार पर ${finalScore}/100 जोखिम स्कोर दिया गया है।`
              ),
        recommendedActions: Array.isArray(parsed.recommendedActions)
          ? parsed.recommendedActions.filter((a: unknown) => typeof a === 'string' && a.trim().length > 0)
          : [
              srvMsg(
                language,
                'Verify the bank-registered recipient name inside your official UPI app before confirming.',
                'ದೃಢೀಕರಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಬ್ಯಾಂಕ್-ನೋಂದಾಯಿತ ಸ್ವೀಕರಿಸುವವರ ಹೆಸರನ್ನು ಪರಿಶೀಲಿಸಿ.',
                'पुष्टि करने से पहले अपने आधिकारिक UPI ऐप के भीतर बैंक-पंजीकृत प्राप्तकर्ता का नाम सत्यापित करें।'
              ),
              srvMsg(
                language,
                'Never enter your UPI PIN if someone claims you are receiving money or a refund.',
                'ಯಾರಾದರೂ ನಿಮಗೆ ಹಣ ಅಥವಾ ಮರುಪಾವತಿ ಬರುತ್ತಿದೆ ಎಂದು ಹೇಳಿದರೆ ಎಂದಿಗೂ UPI PIN ನಮೂದಿಸಬೇಡಿ.',
                'यदि कोई दावा करता है कि आपको पैसे या रिफ़ंड मिल रहे हैं, तो कभी भी अपना UPI PIN दर्ज न करें।'
              ),
            ],
        aiPowered: true,
        analysisMode: 'ai' as const,
        modelName: aiModelUsed,
        unreportedDisclaimer: deterministic.databaseMatch.matched
          ? srvMsg(
              language,
              'Matched FinShield reported fraud database. Payment initiation is blocked inside FinShield.',
              'FinShield ವರದಿಯಾದ ವಂಚನೆ ಡೇಟಾಬೇಸ್‌ಗೆ ಹೊಂದಿಕೆಯಾಗಿದೆ. FinShield ನಲ್ಲಿ ಪಾವತಿಯನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ.',
              'FinShield के रिपोर्टेड धोखाधड़ी डेटाबेस से मेल खाया। FinShield में भुगतान अवरुद्ध किया गया है।'
            )
          : srvMsg(
              language,
              'Unverified Recipient Notice: Zero prior reports do NOT prove safety. FinShield does not have live bank or NPCI account-holder verification.',
              'ಅಪರಿಶೀಲಿತ ಸ್ವೀಕರಿಸುವವರ ಸೂಚನೆ: ಹಳೆಯ ವರದಿಗಳಿಲ್ಲದಿರುವುದು ಸುರಕ್ಷತೆಯನ್ನು ಸಾಬೀತುಪಡಿಸುವುದಿಲ್ಲ. FinShield ನೇರ ಬ್ಯಾಂಕ್ ಅಥವಾ NPCI ಖಾತೆ ಪರಿಶೀಲನೆಯನ್ನು ಹೊಂದಿಲ್ಲ.',
              'असत्यापित प्राप्तकर्ता सूचना: शून्य पिछली रिपोर्ट सुरक्षा का प्रमाण नहीं हैं। FinShield के पास लाइव बैंक या NPCI खाता सत्यापन नहीं है।'
            ),
        analyzedAt: new Date().toISOString(),
      },
    };
  }

  // Deterministic Rule-Based UPI Risk Fallback (never fakes AI)
  const finalScore = deterministic.deterministicScore;
  const { verdict, riskCategory } = classifyRiskScore(finalScore);
  const paymentBlocked = deterministic.paymentBlocked || verdict === 'High Risk';

  const ruleSummary = deterministic.databaseMatch.matched
    ? language === 'kn'
      ? `ನಿಯಮ-ಆಧಾರಿತ ವಿಶ್ಲೇಷಣೆ ಈ ಪಾವತಿಯನ್ನು ನಿರ್ಬಂಧಿಸಿದೆ (${finalScore}/100): "${cleanUpiId}" FinShield ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ${deterministic.databaseMatch.reportCount} ವಂಚನೆ ವರದಿ(ಗಳಿಗೆ) ಹೊಂದಿಕೆಯಾಗಿದೆ.`
      : language === 'hi'
        ? `नियम-आधारित विश्लेषण ने इस भुगतान को अवरुद्ध कर दिया है (${finalScore}/100): "${cleanUpiId}" FinShield डेटाबेस में ${deterministic.databaseMatch.reportCount} धोखाधड़ी रिपोर्ट से मेल खाता है।`
        : `Rule-Based Analysis blocked this payment (${finalScore}/100): "${cleanUpiId}" matched ${deterministic.databaseMatch.reportCount} reported fraud record(s) in FinShield's database.`
    : language === 'kn'
      ? `ನಿಯಮ-ಆಧಾರಿತ ವಿಶ್ಲೇಷಣೆಯು ${finalScore}/100 ಅಂಕ ನೀಡಿದೆ. FinShield ನೇರ ಬ್ಯಾಂಕ್ ಅಥವಾ NPCI ಖಾತೆ ಪರಿಶೀಲನೆಯನ್ನು ಹೊಂದಿಲ್ಲ; ಆದ್ದರಿಂದ ಸ್ವೀಕರಿಸುವವರ ಗುರುತು ಅಪರಿಶೀಲಿತವಾಗಿದೆ.`
      : language === 'hi'
        ? `नियम-आधारित विश्लेषण ने ${finalScore}/100 स्कोर दिया है। FinShield के पास लाइव बैंक या NPCI स्वामित्व सत्यापन नहीं है, इसलिए प्राप्तकर्ता की पहचान असत्यापित रहती है।`
        : `Rule-Based Analysis assigned ${finalScore}/100 (${verdict === 'Low Risk' ? 'Safe / Low Risk' : verdict}) using ${deterministic.inputType === 'mobile' ? 'mobile number' : 'VPA'} syntax, PSP handle lookup (${deterministic.knownNpciHandleListMatch ? 'known PSP handle' : 'unrecognized PSP handle'}), keyword patterns, and transfer amount. FinShield does not have live bank or NPCI ownership verification, so recipient identity remains unverified.`;

  const localizedBlockedActions =
    language === 'kn'
      ? [
          'ಗುರುತಿಸಲಾದ ಈ ಸ್ವೀಕರಿಸುವವರಿಗೆ ಯಾವುದೇ UPI ಅಥವಾ ಗೇಟ್‌ವೇ ಪಾವತಿ ಮಾಡಬೇಡಿ.',
          'ಮರುಪಾವತಿ ಅಥವಾ ಬಹುಮಾನ ಪಡೆಯಲು ಎಂದಿಗೂ UPI PIN ನಮೂದಿಸಬೇಡಿ.',
          'ಈ ವಂಚಕ ID ಯನ್ನು 1930 ಅಥವಾ cybercrime.gov.in ಗೆ ವರದಿ ಮಾಡಿ.',
        ]
      : language === 'hi'
        ? [
            'इस संदिग्ध प्राप्तकर्ता को कोई भी UPI या गेटवे भुगतान न करें।',
            'रिफ़ंड, कैशबैक या इनाम पाने के लिए कभी भी UPI PIN दर्ज न करें।',
            'इस प्राप्तकर्ता की रिपोर्ट 1930 या cybercrime.gov.in पर करें।',
          ]
        : [
            'Do NOT initiate or approve any UPI or gateway payment to this flagged recipient.',
            'Never enter your UPI PIN to claim a refund, cashback, or prize.',
            'Log this recipient in FinShield Incident Center or report to 1930 / cybercrime.gov.in.',
          ];

  const localizedCautionActions =
    language === 'kn'
      ? [
          'UPI PIN ನಮೂದಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಬ್ಯಾಂಕ್-ನೋಂದಾಯಿತ ಹೆಸರನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
          'ಸರ್ವರ್-ಪರಿಶೀಲಿತ ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ ಪರೀಕ್ಷೆಗಾಗಿ Cashfree Hosted Checkout ಬಳಸಿ.',
        ]
      : language === 'hi'
        ? [
            'UPI PIN दर्ज करने से पहले अपने आधिकारिक UPI ऐप में बैंक-पंजीकृत खाता नाम की पुष्टि करें।',
            'सर्वर-सत्यापित सैंडबॉक्स परीक्षण के लिए Cashfree Hosted Checkout का उपयोग करें।',
          ]
        : [
            'Confirm the bank-registered account name inside your official UPI app before entering your UPI PIN.',
            'Use Cashfree Hosted Checkout (TEST Sandbox) separately if you want server-verified sandbox gateway testing.',
          ];

  const localizedDisclaimer = deterministic.databaseMatch.matched
    ? language === 'kn'
      ? 'FinShield ವರದಿಯಾದ ವಂಚನೆ ಡೇಟಾಬೇಸ್‌ಗೆ ಹೊಂದಿಕೆಯಾಗಿದೆ. ಪಾವತಿಯನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ.'
      : language === 'hi'
        ? 'FinShield के रिपोर्टेड धोखाधड़ी डेटाबेस से मेल खाया। भुगतान अवरुद्ध किया गया है।'
        : 'Matched FinShield reported fraud database. Payment initiation is blocked inside FinShield.'
    : language === 'kn'
      ? 'ಅಪರಿಶೀಲಿತ ಸ್ವೀಕರಿಸುವವರ ಸೂಚನೆ: ಹಳೆಯ ವರದಿಗಳಿಲ್ಲದಿರುವುದು ಸುರಕ್ಷತೆಯನ್ನು ಸಾಬೀತುಪಡಿಸುವುದಿಲ್ಲ.'
      : language === 'hi'
        ? 'असत्यापित प्राप्तकर्ता सूचना: पिछली रिपोर्ट न होना सुरक्षा का प्रमाण नहीं है।'
        : 'Unverified Recipient Notice: Zero prior reports do NOT prove safety. FinShield does not have live bank or NPCI account-holder verification.';

  return {
    ok: true as const,
    payload: {
      upiId: cleanUpiId,
      effectiveVpa,
      inputType: deterministic.inputType,
      recipientName: cleanRecipientName || undefined,
      amount: numericAmount,
      transactionNote: cleanNote || undefined,
      transactionRef: cleanTr || undefined,
      riskScore: finalScore,
      riskCategory,
      verdict,
      paymentBlocked,
      databaseMatch: deterministic.databaseMatch,
      verifiedFacts: deterministic.verifiedInformation,
      verifiedInformation: deterministic.verifiedInformation,
      unverifiedInformation: deterministic.unverifiedInformation,
      scoreBreakdown: deterministic.scoreBreakdown,
      warnings: deterministic.warnings,
      aiSummary: ruleSummary,
      recommendedActions: paymentBlocked ? localizedBlockedActions : localizedCautionActions,
      aiPowered: false,
      analysisMode: 'rule-based' as const,
      modelName: 'FinShield Deterministic Risk Engine',
      fallbackReason:
        failureNotes[0] ||
        srvMsg(
          language,
          'Evaluated deterministically via FinShield Rule-Based UPI Risk Engine (no external AI required).',
          'FinShield ನಿಯಮ-ಆಧಾರಿತ UPI ಅಪಾಯ ಎಂಜಿನ್ ಮೂಲಕ ವಿಶ್ಲೇಷಿಸಲಾಗಿದೆ (ಬಾಹ್ಯ AI ಅಗತ್ಯವಿಲ್ಲ).',
          'FinShield नियम-आधारित UPI जोखिम इंजन द्वारा मूल्यांकित (बाहरी AI आवश्यक नहीं)।'
        ),
      unreportedDisclaimer: localizedDisclaimer,
      analyzedAt: new Date().toISOString(),
    },
  };
}

async function evaluateMobileTransactionWithExistingEngine(
  input: MobileTransactionEngineInput
): Promise<MobileTransactionEngineOutcome> {
  const outcome = await evaluateUpiPaymentWithExistingEngine(input);
  if (!outcome.ok) {
    return {
      valid: false,
      status: outcome.status,
      error: outcome.error,
      code: outcome.code,
    };
  }
  return {
    valid: true,
    result: outcome.payload,
  };
}

// FinShield Secure Pay: Server-side UPI Risk Database & AI + Rule-Based Payment Protection
app.post('/api/gemini/analyze-upi-payment', async (req: Request, res: Response) => {
  const language = extractRequestLanguage(req);
  const sensitiveField = findProhibitedSensitiveField(req.body);
  if (sensitiveField) {
    return res.status(400).json({
      error: srvMsg(
        language,
        'Security Policy Violation: FinShield never collects or processes UPI PINs, OTPs, or banking passwords.',
        'ಭದ್ರತಾ ನೀತಿ ಉಲ್ಲಂಘನೆ: FinShield ಎಂದಿಗೂ UPI PIN, OTP ಅಥವಾ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.',
        'सुरक्षा नीति उल्लंघन: FinShield कभी भी UPI PIN, OTP या बैंकिंग पासवर्ड संग्रहीत या संसाधित नहीं करता है।'
      ),
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const outcome = await evaluateUpiPaymentWithExistingEngine({
    ...(req.body ?? {}),
    language,
  });
  if (!outcome.ok) {
    return res.status(outcome.status).json({
      error: outcome.error,
      code: outcome.code,
    });
  }
  return res.json(outcome.payload);
});


// Simulated payment execution disabled — real Cashfree Sandbox orders & server verification required
app.post('/api/secure-pay/demo-execute', (_req: Request, res: Response) => {
  return res.status(410).json({
    error:
      'Simulated payments are disabled. Use the official Cashfree Test Checkout to create and verify a real sandbox payment session.',
    code: 'SIMULATED_PAYMENT_DISABLED',
  });
});

// =============================================================================
// Genuine Desktop-to-Mobile Single-Use UPI Handoff Store (/api/secure-pay/handoff)
// =============================================================================
const HANDOFF_DB_FILE = path.join(path.resolve(__dirname, 'data'), 'upi-handoff-sessions.json');
const HANDOFF_TTL_MS = 10 * 60 * 1000; // Short-lived 10-minute single-use window

type ServerHandoffStatus =
  | 'awaiting_open'
  | 'awaiting_scan'
  | 'mobile_opened'
  | 'app_launched'
  | 'completed_unverified'
  | 'failed'
  | 'cancelled';

interface ServerHandoffSession {
  handoffId: string;
  ownerUserId?: string;
  upiId: string;
  effectiveVpa: string;
  inputType: 'vpa' | 'mobile';
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  verdict: 'Low Risk' | 'Suspicious' | 'High Risk';
  riskScore: number;
  status: ServerHandoffStatus;
  selectedApp?: string;
  utrRef?: string;
  statusMessage?: string;
  handoffUrl: string;
  singleUseConsumed: boolean;
  claimedAt?: string;
  tokenHash?: string;
  claimProofHash?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

const VALID_HANDOFF_STATUSES = new Set<ServerHandoffStatus>([
  'awaiting_open',
  'awaiting_scan',
  'mobile_opened',
  'app_launched',
  'completed_unverified',
  'failed',
  'cancelled',
]);

const handoffSessionsStore = new Map<string, ServerHandoffSession>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEquals(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    const aBuf = Buffer.from(aHex, 'hex');
    const bBuf = Buffer.from(bHex, 'hex');
    if (aBuf.length === 0 || aBuf.length !== bBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
}

function toPublicHandoffSession(
  session: ServerHandoffSession,
  overrideHandoffUrl?: string
): Omit<ServerHandoffSession, 'tokenHash' | 'claimProofHash' | 'ownerUserId'> {
  const { tokenHash: _th, claimProofHash: _cph, ownerUserId: _uid, ...publicFields } = session;
  return {
    ...publicFields,
    ...(overrideHandoffUrl ? { handoffUrl: overrideHandoffUrl } : {}),
  };
}

function loadHandoffDb(): void {
  try {
    if (!fs.existsSync(HANDOFF_DB_FILE)) return;
    const raw = fs.readFileSync(HANDOFF_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const now = Date.now();
      for (const item of parsed) {
        if (item && typeof item.handoffId === 'string' && Date.parse(item.expiresAt) > now) {
          handoffSessionsStore.set(item.handoffId, {
            ...(item as ServerHandoffSession),
            singleUseConsumed: Boolean(item.singleUseConsumed),
          });
        }
      }
    }
  } catch (err) {
    console.error('Failed to load UPI handoff store:', err);
  }
}

function persistHandoffDb(): void {
  try {
    const dir = path.dirname(HANDOFF_DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const now = Date.now();
    const active = Array.from(handoffSessionsStore.values())
      .filter((s) => Date.parse(s.expiresAt) > now)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, 100);
    const tmpFile = `${HANDOFF_DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(active, null, 2), 'utf8');
    fs.renameSync(tmpFile, HANDOFF_DB_FILE);
  } catch (err) {
    console.error('Failed to persist UPI handoff store:', err);
  }
}

loadHandoffDb();

function resolvePublicBaseOrigin(req: Request): string {
  const httpsOrigin = resolveSafeHttpsOrigin(req);
  if (httpsOrigin) return httpsOrigin;

  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid origin header
    }
  }

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (/^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    const proto = req.protocol === 'https' ? 'https' : 'http';
    return `${proto}://${host}`;
  }
  return `http://localhost:${PORT}`;
}

app.post('/api/secure-pay/handoff', (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({
      error: srvMsg(lang, 'Invalid request origin.', 'ಅಮಾನ್ಯ ವಿನಂತಿ ಮೂಲ.', 'अमान्य अनुरोध मूल।'),
      code: 'CSRF_BLOCKED',
    });
  }
  const activeSession = requireSession(req, res);
  if (!activeSession) return;

  const body = req.body ?? {};
  const sensitiveField = findProhibitedSensitiveField(body);
  if (sensitiveField) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'FinShield never collects or stores UPI PINs, OTPs, or banking passwords.',
        'FinShield ಎಂದಿಗೂ UPI PIN, OTP ಅಥವಾ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.',
        'FinShield कभी भी UPI PIN, OTP या बैंकिंग पासवर्ड संग्रहीत नहीं करता है।'
      ),
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const {
    upiId,
    preferredPspHandle,
    recipientName,
    amount,
    transactionNote,
    transactionRef,
    verdict,
    riskScore,
    confirmedByUser,
    suspiciousReviewConfirmed,
    localDatabaseMatch,
  } = body;

  const cleanTr =
    typeof transactionRef === 'string'
      ? transactionRef.trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 35)
      : '';

  const deterministicCheck = evaluateDeterministicUpiRisk({
    upiId: typeof upiId === 'string' ? upiId : '',
    preferredPspHandle: typeof preferredPspHandle === 'string' ? preferredPspHandle : undefined,
    recipientName: typeof recipientName === 'string' ? recipientName.slice(0, 100) : undefined,
    amount: Number(amount),
    transactionNote: typeof transactionNote === 'string' ? transactionNote.slice(0, 140) : undefined,
    transactionRef: cleanTr || undefined,
    reportedDbMatch:
      localDatabaseMatch && typeof localDatabaseMatch === 'object' ? localDatabaseMatch : null,
    language: lang,
  });

  if (!deterministicCheck.valid) {
    return res.status(400).json({
      error:
        deterministicCheck.validationError ||
        srvMsg(
          lang,
          'Valid recipient UPI ID or mobile and amount are required.',
          'ಮಾನ್ಯ ಸ್ವೀಕರಿಸುವವರ UPI ID ಅಥವಾ ಮೊಬೈಲ್ ಮತ್ತು ಮೊತ್ತ ಅಗತ್ಯವಿದೆ.',
          'मान्य प्राप्तकर्ता UPI ID या मोबाइल नंबर और राशि आवश्यक है।'
        ),
      code: 'INVALID_PAYMENT_INPUT',
    });
  }

  if (verdict === 'High Risk' || deterministicCheck.paymentBlocked) {
    return res.status(422).json({
      error: srvMsg(
        lang,
        'Blocked by FinShield Secure Pay: High-Risk recipients cannot start a mobile payment handoff.',
        'FinShield Secure Pay ಮೂಲಕ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ: ಹೆಚ್ಚಿನ ಅಪಾಯದ ಸ್ವೀಕರಿಸುವವರು ಮೊಬೈಲ್ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
        'FinShield Secure Pay द्वारा अवरुद्ध: उच्च-जोखिम वाले प्राप्तकर्ता मोबाइल भुगतान हैंडऑफ़ शुरू नहीं कर सकते।'
      ),
      code: 'HIGH_RISK_BLOCKED',
    });
  }

  if (confirmedByUser !== true) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Explicit user confirmation is required before starting a mobile payment handoff.',
        'ಮೊಬೈಲ್ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಪ್ರಾರಂಭಿಸುವ ಮೊದಲು ಬಳಕೆದಾರರ ಸ್ಪಷ್ಟ ದೃಢೀಕರಣ ಅಗತ್ಯವಿದೆ.',
        'मोबाइल भुगतान हैंडऑफ़ शुरू करने से पहले स्पष्ट उपयोगकर्ता पुष्टि आवश्यक है।'
      ),
      code: 'CONFIRMATION_REQUIRED',
    });
  }

  if (verdict === 'Suspicious' && suspiciousReviewConfirmed !== true) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Suspicious recipient acknowledgments must be checked before handoff.',
        'ಹ್ಯಾಂಡ್‌ಆಫ್‌ಗೆ ಮೊದಲು ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ದೃಢೀಕರಣಗಳನ್ನು ಗುರುತಿಸಬೇಕು.',
        'हैंडऑफ़ से पहले संदिग्ध प्राप्तकर्ता स्वीकृति पर टिक करना आवश्यक है।'
      ),
      code: 'SUSPICIOUS_REVIEW_REQUIRED',
    });
  }

  const handoffId = `HND_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const oneTimeToken = crypto.randomBytes(16).toString('hex');
  const origin = resolvePublicBaseOrigin(req);
  const now = Date.now();
  const createdIso = new Date(now).toISOString();
  const expiresIso = new Date(now + HANDOFF_TTL_MS).toISOString();
  const baseHandoffUrl = `${origin}/?pay_handoff=${encodeURIComponent(handoffId)}`;
  const singleUseShareUrl = `${baseHandoffUrl}&token=${encodeURIComponent(oneTimeToken)}`;

  const session: ServerHandoffSession = {
    handoffId,
    ownerUserId: activeSession.userId,
    upiId: deterministicCheck.cleanUpiId,
    effectiveVpa: deterministicCheck.effectiveVpa,
    inputType: deterministicCheck.inputType,
    recipientName:
      typeof recipientName === 'string' && recipientName.trim()
        ? recipientName.trim().slice(0, 100)
        : undefined,
    amount: Number(Number(amount).toFixed(2)),
    transactionNote:
      typeof transactionNote === 'string' && transactionNote.trim()
        ? transactionNote.trim().slice(0, 140)
        : undefined,
    transactionRef: cleanTr || undefined,
    verdict: verdict === 'Suspicious' ? 'Suspicious' : 'Low Risk',
    riskScore: Number.isFinite(Number(riskScore))
      ? Math.max(0, Math.min(100, Math.round(Number(riskScore))))
      : deterministicCheck.deterministicScore,
    status: 'awaiting_open',
    statusMessage: srvMsg(
      lang,
      'Pending — Waiting for you to open this one-time link on your Android phone.',
      'ಬಾಕಿ ಇದೆ — ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಈ ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ತೆರೆಯಲು ಕಾಯಲಾಗುತ್ತಿದೆ.',
      'लंबित — आपके Android फ़ोन पर यह एक-बार का लिंक खुलने की प्रतीक्षा है।'
    ),
    handoffUrl: baseHandoffUrl,
    singleUseConsumed: false,
    tokenHash: sha256Hex(oneTimeToken),
    createdAt: createdIso,
    updatedAt: createdIso,
    expiresAt: expiresIso,
  };

  handoffSessionsStore.set(handoffId, session);
  persistHandoffDb();

  return res.status(201).json({
    session: toPublicHandoffSession(session, singleUseShareUrl),
  });
});

app.post('/api/secure-pay/handoff/:id/claim', (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  const sensitiveField = findProhibitedSensitiveField(req.body);
  if (sensitiveField) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'FinShield never accepts or stores UPI PINs, OTPs, or banking passwords.',
        'FinShield ಎಂದಿಗೂ UPI PIN, OTP ಅಥವಾ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ ಅಥವಾ ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.',
        'FinShield कभी भी UPI PIN, OTP या बैंकिंग पासवर्ड स्वीकार या संग्रहीत नहीं करता है।'
      ),
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const handoffId = String(req.params.id || '').trim();
  if (!/^HND_[A-F0-9]{12}$/.test(handoffId)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid mobile handoff ID format.',
        'ಅಮಾನ್ಯ ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ID ಸ್ವರೂಪ.',
        'अमान्य मोबाइल हैंडऑफ़ ID प्रारूप।'
      ),
      code: 'INVALID_HANDOFF_ID',
    });
  }

  const session = handoffSessionsStore.get(handoffId);
  if (!session) {
    return res.status(404).json({
      error: srvMsg(
        lang,
        'Mobile handoff link not found or expired. Generate a new link from your laptop.',
        'ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಅವಧಿ ಮೀರಿದೆ. ನಿಮ್ಮ ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಿಂದ ಹೊಸ ಲಿಂಕ್ ರಚಿಸಿ.',
        'मोबाइल हैंडऑफ़ लिंक नहीं मिला या समाप्त हो गया है। अपने लैपटॉप से नया लिंक बनाएं।'
      ),
      code: 'HANDOFF_NOT_FOUND',
    });
  }

  if (Date.parse(session.expiresAt) <= Date.now()) {
    handoffSessionsStore.delete(handoffId);
    persistHandoffDb();
    return res.status(410).json({
      error: srvMsg(
        lang,
        'This one-time payment handoff link has expired. Generate a new link from your laptop.',
        'ಈ ಒಂದು-ಬಾರಿಯ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ಅವಧಿ ಮೀರಿದೆ. ನಿಮ್ಮ ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಿಂದ ಹೊಸ ಲಿಂಕ್ ರಚಿಸಿ.',
        'यह एक-बार का भुगतान हैंडऑफ़ लिंक समाप्त हो गया है। अपने लैपटॉप से नया लिंक बनाएं।'
      ),
      code: 'HANDOFF_EXPIRED',
    });
  }

  const headerClaim = typeof req.headers['x-handoff-claim'] === 'string' ? req.headers['x-handoff-claim'].trim() : '';
  const bodyClaim = typeof req.body?.claimProof === 'string' ? req.body.claimProof.trim() : '';
  const suppliedClaimProof = headerClaim || bodyClaim;

  // Allow the same already-claimed mobile browser tab to reload its active session
  if (
    suppliedClaimProof &&
    session.claimProofHash &&
    timingSafeHexEquals(sha256Hex(suppliedClaimProof), session.claimProofHash)
  ) {
    return res.json({ session: toPublicHandoffSession(session) });
  }

  // Reject any second open attempt once the single-use token has been consumed
  if (session.singleUseConsumed) {
    return res.status(410).json({
      error: srvMsg(
        lang,
        'This one-time payment handoff link has already been used. Generate a new link from your laptop.',
        'ಈ ಒಂದು-ಬಾರಿಯ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ಅನ್ನು ಈಗಾಗಲೇ ಬಳಸಲಾಗಿದೆ. ನಿಮ್ಮ ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಿಂದ ಹೊಸ ಲಿಂಕ್ ರಚಿಸಿ.',
        'यह एक-बार का भुगतान हैंडऑफ़ लिंक पहले ही उपयोग किया जा चुका है। अपने लैपटॉप से नया लिंक बनाएं।'
      ),
      code: 'HANDOFF_ALREADY_USED',
    });
  }

  const suppliedToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!suppliedToken || !session.tokenHash || !timingSafeHexEquals(sha256Hex(suppliedToken), session.tokenHash)) {
    return res.status(403).json({
      error: srvMsg(
        lang,
        'Invalid or missing one-time handoff security token. Use the full link generated on your laptop.',
        'ಅಮಾನ್ಯ ಅಥವಾ ಕಾಣೆಯಾದ ಒಂದು-ಬಾರಿಯ ಹ್ಯಾಂಡ್‌ಆಫ್ ಭದ್ರತಾ ಟೋಕನ್. ನಿಮ್ಮ ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಲ್ಲಿ ರಚಿಸಿದ ಪೂರ್ಣ ಲಿಂಕ್ ಬಳಸಿ.',
        'अमान्य या अनुपस्थित एक-बार का हैंडऑफ़ सुरक्षा टोकन। अपने लैपटॉप पर जेनरेट किया गया पूरा लिंक उपयोग करें।'
      ),
      code: 'INVALID_HANDOFF_TOKEN',
    });
  }

  const nowIso = new Date().toISOString();
  const claimProof = crypto.randomBytes(24).toString('hex');
  const updated: ServerHandoffSession = {
    ...session,
    singleUseConsumed: true,
    claimedAt: nowIso,
    tokenHash: undefined,
    claimProofHash: sha256Hex(claimProof),
    status: session.status === 'awaiting_open' || session.status === 'awaiting_scan' ? 'mobile_opened' : session.status,
    statusMessage:
      session.status === 'awaiting_open' || session.status === 'awaiting_scan'
        ? srvMsg(
            lang,
            'Opened on mobile browser. Payment status is Pending until authorized in your UPI app and verified.',
            'ಮೊಬೈಲ್ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ತೆರೆಯಲಾಗಿದೆ. ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ದೃಢೀಕರಿಸುವವರೆಗೆ ಪಾವತಿ ಸ್ಥಿತಿ ಬಾಕಿ ಇರುತ್ತದೆ.',
            'मोबाइल ब्राउज़र पर खोला गया। आपके UPI ऐप में अधिकृत और सत्यापित होने तक भुगतान स्थिति लंबित रहती है।'
          )
        : session.statusMessage,
    updatedAt: nowIso,
  };

  handoffSessionsStore.set(handoffId, updated);
  persistHandoffDb();

  return res.json({
    session: toPublicHandoffSession(updated),
    claimProof,
  });
});

app.get('/api/secure-pay/handoff/:id', (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  const handoffId = String(req.params.id || '').trim();
  if (!/^HND_[A-F0-9]{12}$/.test(handoffId)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid mobile handoff ID format.',
        'ಅಮಾನ್ಯ ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ID ಸ್ವರೂಪ.',
        'अमान्य मोबाइल हैंडऑफ़ ID प्रारूप।'
      ),
      code: 'INVALID_HANDOFF_ID',
    });
  }
  const session = handoffSessionsStore.get(handoffId);
  if (!session) {
    return res.status(404).json({
      error: srvMsg(
        lang,
        'Mobile handoff session not found or expired.',
        'ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ಸೆಷನ್ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಅವಧಿ ಮೀರಿದೆ.',
        'मोबाइल हैंडऑफ़ सत्र नहीं मिला या समाप्त हो गया।'
      ),
      code: 'HANDOFF_NOT_FOUND',
    });
  }
  if (Date.parse(session.expiresAt) <= Date.now()) {
    handoffSessionsStore.delete(handoffId);
    persistHandoffDb();
    return res.status(410).json({
      error: srvMsg(
        lang,
        'Mobile handoff session has expired. Create a new handoff.',
        'ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ಸೆಷನ್ ಅವಧಿ ಮೀರಿದೆ. ಹೊಸ ಹ್ಯಾಂಡ್‌ಆಫ್ ರಚಿಸಿ.',
        'मोबाइल हैंडऑफ़ सत्र समाप्त हो गया है। नया हैंडऑफ़ बनाएं।'
      ),
      code: 'HANDOFF_EXPIRED',
    });
  }

  const reqSession = extractSessionFromRequest(req);
  const headerClaim =
    typeof req.headers['x-handoff-claim'] === 'string' ? req.headers['x-handoff-claim'].trim() : '';
  const hasOwnerSession =
    Boolean(session.ownerUserId) && Boolean(reqSession && reqSession.userId === session.ownerUserId);
  const hasValidClaim =
    Boolean(headerClaim && session.claimProofHash) &&
    timingSafeHexEquals(sha256Hex(headerClaim), session.claimProofHash!);

  if (session.ownerUserId && !hasOwnerSession && !hasValidClaim) {
    return res.status(403).json({
      error: srvMsg(
        lang,
        'Access denied: only the originating session or claimed mobile device can inspect this handoff.',
        'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ: ಮೂಲ ಸೆಷನ್ ಅಥವಾ ಕ್ಲೈಮ್ ಮಾಡಿದ ಮೊಬೈಲ್ ಸಾಧನ ಮಾತ್ರ ಈ ಹ್ಯಾಂಡ್‌ಆಫ್ ಅನ್ನು ಪರಿಶೀಲಿಸಬಹುದು.',
        'पहुंच अस्वीकृत: केवल मूल सत्र या दावा किया गया मोबाइल डिवाइस ही इस हैंडऑफ़ का निरीक्षण कर सकता है।'
      ),
      code: 'FORBIDDEN',
    });
  }

  return res.json({ session: toPublicHandoffSession(session) });
});

app.patch('/api/secure-pay/handoff/:id', (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  const sensitiveField = findProhibitedSensitiveField(req.body);
  if (sensitiveField) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'FinShield never accepts or stores UPI PINs, OTPs, or banking passwords.',
        'FinShield ಎಂದಿಗೂ UPI PIN, OTP ಅಥವಾ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ ಅಥವಾ ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.',
        'FinShield कभी भी UPI PIN, OTP या बैंकिंग पासवर्ड स्वीकार या संग्रहीत नहीं करता है।'
      ),
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const handoffId = String(req.params.id || '').trim();
  if (!/^HND_[A-F0-9]{12}$/.test(handoffId)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid mobile handoff ID format.',
        'ಅಮಾನ್ಯ ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ID ಸ್ವರೂಪ.',
        'अमान्य मोबाइल हैंडऑफ़ ID प्रारूप।'
      ),
      code: 'INVALID_HANDOFF_ID',
    });
  }
  const session = handoffSessionsStore.get(handoffId);
  if (!session || Date.parse(session.expiresAt) <= Date.now()) {
    return res.status(404).json({
      error: srvMsg(
        lang,
        'Mobile handoff session not found or expired.',
        'ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ಸೆಷನ್ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಅವಧಿ ಮೀರಿದೆ.',
        'मोबाइल हैंडऑफ़ सत्र नहीं मिला या समाप्त हो गया।'
      ),
      code: 'HANDOFF_NOT_FOUND',
    });
  }

  if (session.claimProofHash) {
    const headerClaim = typeof req.headers['x-handoff-claim'] === 'string' ? req.headers['x-handoff-claim'].trim() : '';
    const bodyClaim = typeof req.body?.claimProof === 'string' ? req.body.claimProof.trim() : '';
    const suppliedClaimProof = headerClaim || bodyClaim;
    if (!suppliedClaimProof || !timingSafeHexEquals(sha256Hex(suppliedClaimProof), session.claimProofHash)) {
      return res.status(403).json({
        error: srvMsg(
          lang,
          'Only the mobile session that claimed this one-time link can update its status.',
          'ಈ ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ಅನ್ನು ಕ್ಲೈಮ್ ಮಾಡಿದ ಮೊಬೈಲ್ ಸೆಷನ್ ಮಾತ್ರ ಅದರ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಬಹುದು.',
          'केवल वही मोबाइल सत्र जिसने इस एक-बार के लिंक का दावा किया है, इसकी स्थिति अपडेट कर सकता है।'
        ),
        code: 'HANDOFF_CLAIM_REQUIRED',
      });
    }
  }

  const { status, selectedApp, utrRef, statusMessage } = req.body ?? {};
  if (!VALID_HANDOFF_STATUSES.has(status)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid handoff status update.',
        'ಅಮಾನ್ಯ ಹ್ಯಾಂಡ್‌ಆಫ್ ಸ್ಥಿತಿ ನವೀಕರಣ.',
        'अमान्य हैंडऑफ़ स्थिति अपडेट।'
      ),
      code: 'INVALID_HANDOFF_STATUS',
    });
  }

  const cleanApp =
    typeof selectedApp === 'string' ? selectedApp.trim().slice(0, 40) : session.selectedApp;
  let cleanUtr = session.utrRef;
  if (typeof utrRef === 'string' && utrRef.trim()) {
    const trimmedUtr = utrRef.trim();
    if (!/^[A-Za-z0-9_-]{6,35}$/.test(trimmedUtr)) {
      return res.status(400).json({
        error: srvMsg(
          lang,
          'UTR / Reference ID must be 6–35 alphanumeric characters.',
          'UTR / ಉಲ್ಲೇಖ ID 6–35 ಅಕ್ಷರ-ಅಂಕಿಗಳನ್ನು ಹೊಂದಿರಬೇಕು.',
          'UTR / संदर्भ ID 6–35 अक्षर-अंकों का होना चाहिए।'
        ),
        code: 'INVALID_UTR_FORMAT',
      });
    }
    cleanUtr = trimmedUtr;
  }

  const cleanMsg =
    typeof statusMessage === 'string' && statusMessage.trim()
      ? statusMessage.trim().slice(0, 240)
      : session.statusMessage;

  const updated: ServerHandoffSession = {
    ...session,
    status,
    selectedApp: cleanApp,
    utrRef: cleanUtr,
    statusMessage: cleanMsg,
    updatedAt: new Date().toISOString(),
  };
  handoffSessionsStore.set(handoffId, updated);
  persistHandoffDb();

  return res.json({ session: toPublicHandoffSession(updated) });
});

// =============================================================================
// Direct Android UPI Intent Audit Session Store (/api/secure-pay/intents)
// Tracks direct upi://pay intent preparation and return status without ever
// fabricating settlement or collecting UPI PINs/OTPs.
// =============================================================================
const DIRECT_INTENTS_DB_FILE = path.join(path.resolve(__dirname, 'data'), 'upi-intent-sessions.json');
type ServerDirectIntentStatus =
  | 'intent_prepared'
  | 'app_launched'
  | 'returned_unconfirmed'
  | 'user_confirmed_paid'
  | 'failed'
  | 'cancelled';

interface ServerDirectIntentSession {
  intentId: string;
  ownerUserId?: string;
  upiId: string;
  effectiveVpa: string;
  inputType: 'vpa' | 'mobile';
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef: string;
  verdict: 'Low Risk' | 'Suspicious' | 'High Risk';
  riskScore: number;
  selectedApp: string;
  intentUri: string;
  status: ServerDirectIntentStatus;
  gatewayVerified: false;
  utrRef?: string;
  statusMessage?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

function toPublicDirectIntent(
  intent: ServerDirectIntentSession
): Omit<ServerDirectIntentSession, 'ownerUserId'> {
  const { ownerUserId: _uid, ...publicFields } = intent;
  return publicFields;
}

const VALID_DIRECT_INTENT_STATUSES = new Set<ServerDirectIntentStatus>([
  'intent_prepared',
  'app_launched',
  'returned_unconfirmed',
  'user_confirmed_paid',
  'failed',
  'cancelled',
]);

const directIntentSessionsStore = new Map<string, ServerDirectIntentSession>();

function loadDirectIntentsDb(): void {
  try {
    if (!fs.existsSync(DIRECT_INTENTS_DB_FILE)) return;
    const raw = fs.readFileSync(DIRECT_INTENTS_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const now = Date.now();
      for (const item of parsed) {
        if (item && typeof item.intentId === 'string' && Date.parse(item.expiresAt) > now) {
          directIntentSessionsStore.set(item.intentId, item as ServerDirectIntentSession);
        }
      }
    }
  } catch (err) {
    console.error('Failed to load direct UPI intents store:', err);
  }
}

function persistDirectIntentsDb(): void {
  try {
    const dir = path.dirname(DIRECT_INTENTS_DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const now = Date.now();
    const active = Array.from(directIntentSessionsStore.values())
      .filter((s) => Date.parse(s.expiresAt) > now)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, 100);
    const tmpFile = `${DIRECT_INTENTS_DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(active, null, 2), 'utf8');
    fs.renameSync(tmpFile, DIRECT_INTENTS_DB_FILE);
  } catch (err) {
    console.error('Failed to persist direct UPI intents store:', err);
  }
}

loadDirectIntentsDb();

app.post('/api/secure-pay/intents', (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({
      error: srvMsg(lang, 'Invalid request origin.', 'ಅಮಾನ್ಯ ವಿನಂತಿ ಮೂಲ.', 'अमान्य अनुरोध मूल।'),
      code: 'CSRF_BLOCKED',
    });
  }
  const activeSession = requireSession(req, res);
  if (!activeSession) return;

  const body = req.body ?? {};
  const sensitiveField = findProhibitedSensitiveField(body);
  if (sensitiveField) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'FinShield never collects or stores UPI PINs, OTPs, or banking passwords.',
        'FinShield ಎಂದಿಗೂ UPI PIN, OTP ಅಥವಾ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.',
        'FinShield कभी भी UPI PIN, OTP या बैंकिंग पासवर्ड संग्रहीत नहीं करता है।'
      ),
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const {
    upiId,
    preferredPspHandle,
    recipientName,
    amount,
    transactionNote,
    transactionRef,
    selectedApp,
    verdict,
    riskScore,
    confirmedByUser,
    suspiciousReviewConfirmed,
    localDatabaseMatch,
  } = body;

  const cleanTr =
    typeof transactionRef === 'string' && transactionRef.trim()
      ? transactionRef.trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 35)
      : `FSUPI${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const deterministicCheck = evaluateDeterministicUpiRisk({
    upiId: typeof upiId === 'string' ? upiId : '',
    preferredPspHandle: typeof preferredPspHandle === 'string' ? preferredPspHandle : undefined,
    recipientName: typeof recipientName === 'string' ? recipientName.slice(0, 100) : undefined,
    amount: Number(amount),
    transactionNote: typeof transactionNote === 'string' ? transactionNote.slice(0, 140) : undefined,
    transactionRef: cleanTr,
    reportedDbMatch:
      localDatabaseMatch && typeof localDatabaseMatch === 'object' ? localDatabaseMatch : null,
    language: lang,
  });

  if (!deterministicCheck.valid) {
    return res.status(400).json({
      error:
        deterministicCheck.validationError ||
        srvMsg(
          lang,
          'Valid recipient UPI ID or mobile and amount are required.',
          'ಮಾನ್ಯ ಸ್ವೀಕರಿಸುವವರ UPI ID ಅಥವಾ ಮೊಬೈಲ್ ಮತ್ತು ಮೊತ್ತ ಅಗತ್ಯವಿದೆ.',
          'मान्य प्राप्तकर्ता UPI ID या मोबाइल नंबर और राशि आवश्यक है।'
        ),
      code: 'INVALID_PAYMENT_INPUT',
    });
  }

  if (verdict === 'High Risk' || deterministicCheck.paymentBlocked) {
    return res.status(422).json({
      error: srvMsg(
        lang,
        'Blocked by FinShield Secure Pay: High-Risk recipients cannot launch a direct UPI intent.',
        'FinShield Secure Pay ಮೂಲಕ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ: ಹೆಚ್ಚಿನ ಅಪಾಯದ ಸ್ವೀಕರಿಸುವವರಿಗೆ ನೇರ UPI ಇಂಟೆಂಟ್ ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
        'FinShield Secure Pay द्वारा अवरुद्ध: उच्च-जोखिम वाले प्राप्तकर्ता के लिए डायरेक्ट UPI इंटेंट लॉन्च नहीं किया जा सकता।'
      ),
      code: 'HIGH_RISK_BLOCKED',
    });
  }

  if (confirmedByUser !== true) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Explicit user confirmation is required before preparing a UPI payment intent.',
        'UPI ಪಾವತಿ ಇಂಟೆಂಟ್ ಸಿದ್ಧಪಡಿಸುವ ಮೊದಲು ಬಳಕೆದಾರರ ಸ್ಪಷ್ಟ ದೃಢೀಕರಣ ಅಗತ್ಯವಿದೆ.',
        'UPI भुगतान इंटेंट तैयार करने से पहले स्पष्ट उपयोगकर्ता पुष्टि आवश्यक है।'
      ),
      code: 'CONFIRMATION_REQUIRED',
    });
  }

  if (verdict === 'Suspicious' && suspiciousReviewConfirmed !== true) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Suspicious recipient acknowledgments must be checked before launching a UPI intent.',
        'UPI ಇಂಟೆಂಟ್ ಪ್ರಾರಂಭಿಸುವ ಮೊದಲು ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ದೃಢೀಕರಣಗಳನ್ನು ಗುರುತಿಸಬೇಕು.',
        'UPI इंटेंट लॉन्च करने से पहले संदिग्ध प्राप्तकर्ता स्वीकृति पर टिक करना आवश्यक है।'
      ),
      code: 'SUSPICIOUS_REVIEW_REQUIRED',
    });
  }

  const numericAmount = Number(Number(amount).toFixed(2));
  const [vpaUser, vpaHandle] = deterministicCheck.effectiveVpa.split('@');
  const safePa = `${encodeURIComponent(vpaUser)}@${encodeURIComponent(vpaHandle)}`;
  const cleanName =
    typeof recipientName === 'string' && recipientName.trim()
      ? recipientName.trim().replace(/[\u0000-\u001F\u007F<>`"'\\]/g, '').slice(0, 60)
      : vpaUser.replace(/[._-]+/g, ' ').slice(0, 60) || 'UPI Payee';
  const cleanNote =
    typeof transactionNote === 'string' && transactionNote.trim()
      ? transactionNote.trim().replace(/[\u0000-\u001F\u007F<>`"'\\]/g, '').slice(0, 80)
      : '';

  const qp = [
    `pa=${safePa}`,
    `pn=${encodeURIComponent(cleanName)}`,
    `am=${encodeURIComponent(numericAmount.toFixed(2))}`,
    'cu=INR',
    ...(cleanNote ? [`tn=${encodeURIComponent(cleanNote)}`] : []),
    `tr=${encodeURIComponent(cleanTr)}`,
  ].join('&');

  const intentId = `INT_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const now = Date.now();
  const createdIso = new Date(now).toISOString();
  const expiresIso = new Date(now + 30 * 60 * 1000).toISOString();

  const intent: ServerDirectIntentSession = {
    intentId,
    ownerUserId: activeSession.userId,
    upiId: deterministicCheck.cleanUpiId,
    effectiveVpa: deterministicCheck.effectiveVpa,
    inputType: deterministicCheck.inputType,
    recipientName:
      typeof recipientName === 'string' && recipientName.trim()
        ? recipientName.trim().slice(0, 100)
        : undefined,
    amount: numericAmount,
    transactionNote: cleanNote || undefined,
    transactionRef: cleanTr,
    verdict: verdict === 'Suspicious' ? 'Suspicious' : 'Low Risk',
    riskScore: Number.isFinite(Number(riskScore))
      ? Math.max(0, Math.min(100, Math.round(Number(riskScore))))
      : deterministicCheck.deterministicScore,
    selectedApp:
      typeof selectedApp === 'string' && selectedApp.trim()
        ? selectedApp.trim().slice(0, 40)
        : 'All Installed UPI Apps',
    intentUri: `upi://pay?${qp}`,
    status: 'intent_prepared',
    gatewayVerified: false,
    statusMessage: srvMsg(
      lang,
      'Direct UPI intent prepared. Authorize using UPI PIN only inside your official UPI app.',
      'ನೇರ UPI ಇಂಟೆಂಟ್ ಸಿದ್ಧವಾಗಿದೆ. ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಮಾತ್ರ UPI PIN ನಮೂದಿಸಿ ದೃಢೀಕರಿಸಿ.',
      'डायरेक्ट UPI इंटेंट तैयार है। केवल अपने आधिकारिक UPI ऐप के अंदर ही UPI PIN से अधिकृत करें।'
    ),
    createdAt: createdIso,
    updatedAt: createdIso,
    expiresAt: expiresIso,
  };

  directIntentSessionsStore.set(intentId, intent);
  persistDirectIntentsDb();

  return res.status(201).json({ intent: toPublicDirectIntent(intent) });
});

app.get('/api/secure-pay/intents/:id', (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  const activeSession = requireSession(req, res);
  if (!activeSession) return;

  const intentId = String(req.params.id || '').trim();
  if (!/^INT_[A-F0-9]{12}$/.test(intentId)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid Direct UPI intent ID format.',
        'ಅಮಾನ್ಯ ನೇರ UPI ಇಂಟೆಂಟ್ ID ಸ್ವರೂಪ.',
        'अमान्य डायरेक्ट UPI इंटेंट ID प्रारूप।'
      ),
      code: 'INVALID_INTENT_ID',
    });
  }
  const intent = directIntentSessionsStore.get(intentId);
  if (!intent) {
    return res.status(404).json({
      error: srvMsg(
        lang,
        'Direct UPI intent session not found or expired.',
        'ನೇರ UPI ಇಂಟೆಂಟ್ ಸೆಷನ್ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಅವಧಿ ಮೀರಿದೆ.',
        'डायरेक्ट UPI इंटेंट सत्र नहीं मिला या समाप्त हो गया।'
      ),
      code: 'INTENT_NOT_FOUND',
    });
  }
  if (Date.parse(intent.expiresAt) <= Date.now()) {
    directIntentSessionsStore.delete(intentId);
    persistDirectIntentsDb();
    return res.status(410).json({
      error: srvMsg(
        lang,
        'Direct UPI intent session has expired.',
        'ನೇರ UPI ಇಂಟೆಂಟ್ ಸೆಷನ್ ಅವಧಿ ಮೀರಿದೆ.',
        'डायरेक्ट UPI इंटेंट सत्र समाप्त हो गया है।'
      ),
      code: 'INTENT_EXPIRED',
    });
  }
  if (intent.ownerUserId && intent.ownerUserId !== activeSession.userId) {
    return res.status(403).json({
      error: srvMsg(
        lang,
        'Access denied: you can only inspect your own UPI intent sessions.',
        'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ: ನೀವು ನಿಮ್ಮ ಸ್ವಂತ UPI ಇಂಟೆಂಟ್ ಸೆಷನ್‌ಗಳನ್ನು ಮಾತ್ರ ಪರಿಶೀಲಿಸಬಹುದು.',
        'पहुंच अस्वीकृत: आप केवल अपने स्वयं के UPI इंटेंट सत्र देख सकते हैं।'
      ),
      code: 'FORBIDDEN',
    });
  }
  return res.json({ intent: toPublicDirectIntent(intent) });
});

app.patch('/api/secure-pay/intents/:id', (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({
      error: srvMsg(lang, 'Invalid request origin.', 'ಅಮಾನ್ಯ ವಿನಂತಿ ಮೂಲ.', 'अमान्य अनुरोध मूल।'),
      code: 'CSRF_BLOCKED',
    });
  }
  const activeSession = requireSession(req, res);
  if (!activeSession) return;

  const sensitiveField = findProhibitedSensitiveField(req.body);
  if (sensitiveField) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'FinShield never accepts or stores UPI PINs, OTPs, or banking passwords.',
        'FinShield ಎಂದಿಗೂ UPI PIN, OTP ಅಥವಾ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ ಅಥವಾ ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.',
        'FinShield कभी भी UPI PIN, OTP या बैंकिंग पासवर्ड स्वीकार या संग्रहीत नहीं करता है।'
      ),
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const intentId = String(req.params.id || '').trim();
  if (!/^INT_[A-F0-9]{12}$/.test(intentId)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid Direct UPI intent ID format.',
        'ಅಮಾನ್ಯ ನೇರ UPI ಇಂಟೆಂಟ್ ID ಸ್ವರೂಪ.',
        'अमान्य डायरेक्ट UPI इंटेंट ID प्रारूप।'
      ),
      code: 'INVALID_INTENT_ID',
    });
  }
  const intent = directIntentSessionsStore.get(intentId);
  if (!intent || Date.parse(intent.expiresAt) <= Date.now()) {
    return res.status(404).json({
      error: srvMsg(
        lang,
        'Direct UPI intent session not found or expired.',
        'ನೇರ UPI ಇಂಟೆಂಟ್ ಸೆಷನ್ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಅವಧಿ ಮೀರಿದೆ.',
        'डायरेक्ट UPI इंटेंट सत्र नहीं मिला या समाप्त हो गया।'
      ),
      code: 'INTENT_NOT_FOUND',
    });
  }
  if (intent.ownerUserId && intent.ownerUserId !== activeSession.userId) {
    return res.status(403).json({
      error: srvMsg(
        lang,
        'Access denied: you can only update your own UPI intent sessions.',
        'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ: ನೀವು ನಿಮ್ಮ ಸ್ವಂತ UPI ಇಂಟೆಂಟ್ ಸೆಷನ್‌ಗಳನ್ನು ಮಾತ್ರ ನವೀಕರಿಸಬಹುದು.',
        'पहुंच अस्वीकृत: आप केवल अपने स्वयं के UPI इंटेंट सत्र अपडेट कर सकते हैं।'
      ),
      code: 'FORBIDDEN',
    });
  }

  const { status, selectedApp, utrRef, statusMessage } = req.body ?? {};
  if (!VALID_DIRECT_INTENT_STATUSES.has(status)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid direct UPI intent status.',
        'ಅಮಾನ್ಯ ನೇರ UPI ಇಂಟೆಂಟ್ ಸ್ಥಿತಿ.',
        'अमान्य डायरेक्ट UPI इंटेंट स्थिति।'
      ),
      code: 'INVALID_INTENT_STATUS',
    });
  }

  const cleanApp =
    typeof selectedApp === 'string' && selectedApp.trim()
      ? selectedApp.trim().slice(0, 40)
      : intent.selectedApp;
  let cleanUtr = intent.utrRef;
  if (typeof utrRef === 'string' && utrRef.trim()) {
    const trimmedUtr = utrRef.trim();
    if (!/^[A-Za-z0-9_-]{6,35}$/.test(trimmedUtr)) {
      return res.status(400).json({
        error: srvMsg(
          lang,
          'UTR / Reference ID must be 6–35 alphanumeric characters.',
          'UTR / ಉಲ್ಲೇಖ ID 6–35 ಅಕ್ಷರ-ಅಂಕಿಗಳನ್ನು ಹೊಂದಿರಬೇಕು.',
          'UTR / संदर्भ ID 6–35 अक्षर-अंकों का होना चाहिए।'
        ),
        code: 'INVALID_UTR_FORMAT',
      });
    }
    cleanUtr = trimmedUtr;
  }

  const cleanMsg =
    typeof statusMessage === 'string' && statusMessage.trim()
      ? statusMessage.trim().slice(0, 240)
      : intent.statusMessage;

  const updated: ServerDirectIntentSession = {
    ...intent,
    status,
    selectedApp: cleanApp,
    utrRef: cleanUtr,
    statusMessage: cleanMsg,
    gatewayVerified: false,
    updatedAt: new Date().toISOString(),
  };
  directIntentSessionsStore.set(intentId, updated);
  persistDirectIntentsDb();

  return res.json({ intent: toPublicDirectIntent(updated) });
});

// =============================================================================
// Cashfree Payment Gateway (TEST / Sandbox) Integration + Persistent Server DB
// =============================================================================
const CASHFREE_SANDBOX_BASE = 'https://sandbox.cashfree.com/pg';
const CASHFREE_PRODUCTION_BASE = 'https://api.cashfree.com/pg';
const CASHFREE_API_VERSION = '2025-01-01';
const CASHFREE_DB_DIR = path.resolve(__dirname, 'data');
const CASHFREE_DB_FILE = path.join(CASHFREE_DB_DIR, 'cashfree-transactions.json');

type CashfreeMappedStatus =
  | 'Successful'
  | 'Failed'
  | 'Pending Verification'
  | 'Awaiting Payment'
  | 'Cancelled';

interface CashfreeStoredOrder {
  orderId: string;
  userId?: string;
  paymentRecordId?: string;
  cfOrderId?: string;
  amount: number;
  currency: 'INR';
  upiId: string;
  recipientName?: string;
  transactionNote?: string;
  riskScore?: number;
  riskClassification?: 'Low Risk' | 'Suspicious' | 'High Risk';
  status: CashfreeMappedStatus;
  cashfreeOrderStatus: string;
  cfPaymentId?: string;
  paymentMethod?: string;
  paymentMessage: string;
  serverVerified: boolean;
  webhookVerified: boolean;
  webhookEventType?: string;
  createdAt: string;
  updatedAt: string;
}

const cashfreeOrdersStore = new Map<string, CashfreeStoredOrder>();

function loadCashfreeDb(): void {
  try {
    if (!fs.existsSync(CASHFREE_DB_FILE)) return;
    const raw = fs.readFileSync(CASHFREE_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item.orderId === 'string') {
          cashfreeOrdersStore.set(item.orderId, item as CashfreeStoredOrder);
        }
      }
    }
  } catch (err) {
    console.error('Failed to load Cashfree server DB:', err);
  }
}

function persistCashfreeDb(): void {
  try {
    if (!fs.existsSync(CASHFREE_DB_DIR)) {
      fs.mkdirSync(CASHFREE_DB_DIR, { recursive: true });
    }
    const records = Array.from(cashfreeOrdersStore.values()).sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    );
    const tmpFile = `${CASHFREE_DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
    fs.renameSync(tmpFile, CASHFREE_DB_FILE);
  } catch (err) {
    console.error('Failed to persist Cashfree server DB:', err);
  }
}

loadCashfreeDb();

const PROHIBITED_SENSITIVE_FIELDS = new Set([
  'pin',
  'upipin',
  'mpin',
  'otp',
  'cardpin',
  'atmpin',
  'password',
  'passcode',
  'netbankingpassword',
  'cardnumber',
  'cardno',
  'cvv',
  'cvc',
  'expiry',
  'expmonth',
  'expyear',
]);

function findProhibitedSensitiveField(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  for (const key of Object.keys(payload as Record<string, unknown>)) {
    if (PROHIBITED_SENSITIVE_FIELDS.has(key.toLowerCase())) {
      return key;
    }
  }
  return null;
}

function getCashfreeEnvironment(): 'sandbox' | 'production' {
  const raw =
    process.env.CASHFREE_ENVIRONMENT?.trim() ||
    process.env.CASHFREE_ENV?.trim() ||
    '';
  return raw.toLowerCase() === 'production' ? 'production' : 'sandbox';
}

function getCashfreeApiBase(env: 'sandbox' | 'production'): string {
  return env === 'production' ? CASHFREE_PRODUCTION_BASE : CASHFREE_SANDBOX_BASE;
}

function getCashfreeMissingEnvVars(): string[] {
  const missing: string[] = [];
  const hasAppId = Boolean(
    process.env.CASHFREE_APP_ID?.trim() || process.env.CASHFREE_CLIENT_ID?.trim()
  );
  const hasSecret = Boolean(
    process.env.CASHFREE_SECRET_KEY?.trim() || process.env.CASHFREE_CLIENT_SECRET?.trim()
  );
  if (!hasAppId) missing.push('CASHFREE_APP_ID');
  if (!hasSecret) missing.push('CASHFREE_SECRET_KEY');
  return missing;
}

function getCashfreeCredentials(): {
  appId: string;
  secretKey: string;
  environment: 'sandbox' | 'production';
  apiBase: string;
} | null {
  const appId =
    process.env.CASHFREE_APP_ID?.trim() || process.env.CASHFREE_CLIENT_ID?.trim() || '';
  const secretKey =
    process.env.CASHFREE_SECRET_KEY?.trim() || process.env.CASHFREE_CLIENT_SECRET?.trim() || '';
  if (!appId || !secretKey) return null;
  const environment = getCashfreeEnvironment();
  return {
    appId,
    secretKey,
    environment,
    apiBase: getCashfreeApiBase(environment),
  };
}

function resolveSafeHttpsOrigin(req: Request): string | null {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(envUrl)) {
    try {
      return new URL(envUrl).origin;
    } catch {
      // ignore invalid APP_URL
    }
  }

  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();

  if (forwardedProto === 'https' && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    return `https://${host}`;
  }

  return null;
}

function normalizeIndianPhone(rawPhone: unknown): string | null {
  if (typeof rawPhone !== 'string' && typeof rawPhone !== 'number') return null;
  const digits = String(rawPhone).replace(/[\s()-]/g, '');
  const stripped = digits.startsWith('+91')
    ? digits.slice(3)
    : digits.startsWith('91') && digits.length === 12
      ? digits.slice(2)
      : digits.startsWith('0') && digits.length === 11
        ? digits.slice(1)
        : digits;
  return /^[6-9]\d{9}$/.test(stripped) ? stripped : null;
}

function mapCashfreeOrderAndPaymentsStatus(
  orderStatusRaw: string,
  payments: any[],
  lang: AppLanguage = 'en'
): {
  status: CashfreeMappedStatus;
  cashfreeOrderStatus: string;
  cfPaymentId?: string;
  paymentMethod?: string;
  paymentMessage: string;
} {
  const orderStatus = String(orderStatusRaw || 'ACTIVE').toUpperCase();
  const list = Array.isArray(payments)
    ? [...payments].sort((a, b) => {
        const timeA = Date.parse(String(a?.payment_time || a?.payment_completion_time || '')) || 0;
        const timeB = Date.parse(String(b?.payment_time || b?.payment_completion_time || '')) || 0;
        if (timeB !== timeA) return timeB - timeA;
        return Number(b?.cf_payment_id || 0) - Number(a?.cf_payment_id || 0);
      })
    : [];

  // Prefer a SUCCESS payment if present
  const successPayment = list.find(
    (p) => String(p?.payment_status || '').toUpperCase() === 'SUCCESS'
  );
  const latestPayment = successPayment || list[0] || null;

  const cfPaymentId = latestPayment?.cf_payment_id
    ? String(latestPayment.cf_payment_id)
    : undefined;
  const paymentGroup = latestPayment?.payment_group
    ? String(latestPayment.payment_group).toUpperCase()
    : undefined;
  const paymentStatus = latestPayment?.payment_status
    ? String(latestPayment.payment_status).toUpperCase()
    : '';
  const rawMsg =
    typeof latestPayment?.payment_message === 'string' && latestPayment.payment_message.trim()
      ? latestPayment.payment_message.trim()
      : '';

  if (orderStatus === 'PAID' || paymentStatus === 'SUCCESS') {
    return {
      status: 'Successful',
      cashfreeOrderStatus: orderStatus,
      cfPaymentId,
      paymentMethod: paymentGroup,
      paymentMessage:
        rawMsg ||
        srvMsg(
          lang,
          'Payment confirmed as PAID directly by Cashfree Sandbox backend verification.',
          'Cashfree ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ ಬ್ಯಾಕೆಂಡ್ ಪರಿಶೀಲನೆಯಿಂದ ಪಾವತಿ ಯಶಸ್ವಿಯಾಗಿದೆ ಎಂದು ದೃಢೀಕರಿಸಲಾಗಿದೆ.',
          'Cashfree सैंडबॉक्स बैकएंड सत्यापन द्वारा भुगतान PAID के रूप में सीधे पुष्ट किया गया।'
        ),
    };
  }

  if (
    orderStatus === 'TERMINATED' ||
    orderStatus === 'CANCELLED' ||
    paymentStatus === 'CANCELLED' ||
    paymentStatus === 'USER_DROPPED' ||
    paymentStatus === 'VOID'
  ) {
    return {
      status: 'Cancelled',
      cashfreeOrderStatus: orderStatus,
      cfPaymentId,
      paymentMethod: paymentGroup,
      paymentMessage:
        rawMsg ||
        srvMsg(
          lang,
          `Cashfree reported checkout "${paymentStatus || orderStatus}". The payment was cancelled before capture.`,
          `Cashfree ಚೆಕ್‌ಔಟ್ ಸ್ಥಿತಿ "${paymentStatus || orderStatus}" ಎಂದು ವರದಿ ಮಾಡಿದೆ. ಪಾವತಿ ರದ್ದಾಗಿದೆ.`,
          `Cashfree ने चेकआउट स्थिति "${paymentStatus || orderStatus}" बताई है। भुगतान पूर्ण होने से पहले रद्द कर दिया गया।`
        ),
    };
  }

  if (orderStatus === 'EXPIRED' || paymentStatus === 'FAILED') {
    return {
      status: 'Failed',
      cashfreeOrderStatus: orderStatus,
      cfPaymentId,
      paymentMethod: paymentGroup,
      paymentMessage:
        rawMsg ||
        srvMsg(
          lang,
          `Cashfree reported order/payment status "${paymentStatus || orderStatus}". No funds were captured.`,
          `Cashfree ಆದೇಶ/ಪಾವತಿ ಸ್ಥಿತಿ "${paymentStatus || orderStatus}" ಎಂದು ವರದಿ ಮಾಡಿದೆ. ಯಾವುದೇ ಹಣ ಕಡಿತವಾಗಿಲ್ಲ.`,
          `Cashfree ने ऑर्डर/भुगतान स्थिति "${paymentStatus || orderStatus}" बताई है। कोई राशि नहीं काटी गई।`
        ),
    };
  }

  return {
    status: list.length > 0 ? 'Pending Verification' : 'Awaiting Payment',
    cashfreeOrderStatus: orderStatus,
    cfPaymentId,
    paymentMethod: paymentGroup,
    paymentMessage:
      rawMsg ||
      srvMsg(
        lang,
        `Cashfree order status is "${orderStatus}"${paymentStatus ? ` (payment: ${paymentStatus})` : ''}. Awaiting final gateway confirmation.`,
        `Cashfree ಆದೇಶ ಸ್ಥಿತಿ "${orderStatus}" ಆಗಿದೆ${paymentStatus ? ` (ಪಾವತಿ: ${paymentStatus})` : ''}. ಅಂತಿಮ ಗೇಟ್‌ವೇ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.`,
        `Cashfree ऑर्डर स्थिति "${orderStatus}" है${paymentStatus ? ` (भुगतान: ${paymentStatus})` : ''}। अंतिम गेटवे पुष्टि की प्रतीक्षा है।`
      ),
  };
}

// Public non-sensitive Cashfree environment status
app.get('/api/cashfree/config', (_req: Request, res: Response) => {
  const creds = getCashfreeCredentials();
  const environment = creds ? creds.environment : getCashfreeEnvironment();
  return res.json({
    configured: Boolean(creds),
    environment,
    missingVars: getCashfreeMissingEnvVars(),
    webhookSecretConfigured: Boolean(
      process.env.CASHFREE_WEBHOOK_SECRET?.trim() || creds?.secretKey
    ),
  });
});

// Server-verified Cashfree transactions from SQLite DB (scoped strictly to current user/session)
app.get('/api/cashfree/transactions', (req: Request, res: Response) => {
  const activeSession = requireSession(req, res);
  if (!activeSession) return;

  const records = listUserCashfreePaymentRecords(activeSession.userId).map((rec) => ({
    orderId: rec.providerOrderId || rec.id,
    cfOrderId: rec.cfOrderId,
    amount: rec.amount,
    currency: 'INR' as const,
    upiId: rec.recipientUpiId,
    recipientName: rec.recipientName,
    transactionNote: rec.paymentNote,
    status: rec.paymentStatus,
    cashfreeOrderStatus:
      rec.paymentStatus === 'Successful'
        ? 'PAID'
        : rec.paymentStatus === 'Failed'
          ? 'FAILED'
          : rec.paymentStatus === 'Cancelled'
            ? 'CANCELLED'
            : 'ACTIVE',
    cfPaymentId: rec.cfPaymentId,
    paymentMethod: rec.providerPaymentMethod,
    paymentMessage: rec.statusMessage || `Cashfree status: ${rec.paymentStatus}`,
    serverVerified: rec.serverVerified,
    webhookVerified: rec.webhookVerified,
    webhookEventType: rec.webhookEventType,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  }));

  return res.json({
    transactions: records,
    environment: getCashfreeEnvironment(),
  });
});

// Create Cashfree Payment Order (Sandbox / Production based on server env)
app.post('/api/cashfree/create-order', async (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({
      error: srvMsg(lang, 'Invalid request origin.', 'ಅಮಾನ್ಯ ವಿನಂತಿ ಮೂಲ.', 'अमान्य अनुरोध मूल।'),
      code: 'CSRF_BLOCKED',
    });
  }
  const activeSession = requireSession(req, res);
  if (!activeSession) return;

  const body = req.body ?? {};

  const sensitiveField = findProhibitedSensitiveField(body);
  if (sensitiveField) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Security Policy Violation: FinShield never accepts, collects, or stores UPI PINs, passwords, or card details.',
        'ಭದ್ರತಾ ನೀತಿ ಉಲ್ಲಂಘನೆ: FinShield ಎಂದಿಗೂ UPI PIN, ಪಾಸ್‌ವರ್ಡ್‌ಗಳು ಅಥವಾ ಕಾರ್ಡ್ ವಿವರಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ.',
        'सुरक्षा नीति उल्लंघन: FinShield कभी भी UPI PIN, पासवर्ड या कार्ड विवरण स्वीकार या संग्रहीत नहीं करता है।'
      ),
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const {
    paymentRecordId,
    upiId,
    preferredPspHandle,
    recipientName,
    amount,
    transactionNote,
    verdict,
    riskScore,
    confirmedByUser,
    suspiciousReviewConfirmed,
    customerName,
    customerPhone,
    customerEmail,
    localDatabaseMatch,
  } = body;

  const deterministicCheck = evaluateDeterministicUpiRisk({
    upiId: typeof upiId === 'string' ? upiId : '',
    preferredPspHandle: typeof preferredPspHandle === 'string' ? preferredPspHandle : undefined,
    recipientName: typeof recipientName === 'string' ? recipientName.slice(0, 100) : undefined,
    amount: Number(amount),
    transactionNote: typeof transactionNote === 'string' ? transactionNote.slice(0, 140) : undefined,
    reportedDbMatch:
      localDatabaseMatch && typeof localDatabaseMatch === 'object' ? localDatabaseMatch : null,
    language: lang,
  });

  if (!deterministicCheck.valid) {
    return res.status(400).json({
      error:
        deterministicCheck.validationError ||
        srvMsg(
          lang,
          'Valid recipient UPI ID and INR amount are required.',
          'ಮಾನ್ಯ ಸ್ವೀಕರಿಸುವವರ UPI ID ಮತ್ತು INR ಮೊತ್ತ ಅಗತ್ಯವಿದೆ.',
          'मान्य प्राप्तकर्ता UPI ID और INR राशि आवश्यक है।'
        ),
      code: 'INVALID_PAYMENT_INPUT',
    });
  }

  if (verdict === 'High Risk' || deterministicCheck.paymentBlocked) {
    return res.status(422).json({
      error: srvMsg(
        lang,
        'Blocked by FinShield Secure Pay: High-Risk or reported fraudulent UPI IDs cannot initiate Cashfree orders.',
        'FinShield Secure Pay ಮೂಲಕ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ: ಹೆಚ್ಚಿನ ಅಪಾಯದ ಅಥವಾ ವರದಿಯಾದ ವಂಚಕ UPI ID ಗಳಿಗೆ Cashfree ಆದೇಶಗಳನ್ನು ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
        'FinShield Secure Pay द्वारा अवरुद्ध: उच्च-जोखिम या रिपोर्ट की गई धोखाधड़ी वाली UPI ID के लिए Cashfree ऑर्डर शुरू नहीं किए जा सकते।'
      ),
      code: 'HIGH_RISK_BLOCKED',
    });
  }

  if (confirmedByUser !== true) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Explicit user confirmation is required before creating a Cashfree payment order.',
        'Cashfree ಪಾವತಿ ಆದೇಶವನ್ನು ರಚಿಸುವ ಮೊದಲು ಬಳಕೆದಾರರ ಸ್ಪಷ್ಟ ದೃಢೀಕರಣ ಅಗತ್ಯವಿದೆ.',
        'Cashfree भुगतान ऑर्डर बनाने से पहले स्पष्ट उपयोगकर्ता पुष्टि आवश्यक है।'
      ),
      code: 'CONFIRMATION_REQUIRED',
    });
  }

  if (verdict === 'Suspicious' && suspiciousReviewConfirmed !== true) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Suspicious recipient review acknowledgments must be completed first.',
        'ಮೊದಲು ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ಪರಿಶೀಲನೆ ದೃಢೀಕರಣಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಬೇಕು.',
        'पहले संदिग्ध प्राप्तकर्ता समीक्षा स्वीकृति पूरी करनी होगी।'
      ),
      code: 'SUSPICIOUS_REVIEW_REQUIRED',
    });
  }

  const normalizedPhone = normalizeIndianPhone(customerPhone);
  if (!normalizedPhone) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Enter a valid 10-digit Indian mobile number (starting with 6-9) for Cashfree checkout.',
        'Cashfree ಚೆಕ್‌ಔಟ್‌ಗಾಗಿ ಮಾನ್ಯ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು (6-9 ರಿಂದ ಪ್ರಾರಂಭ) ನಮೂದಿಸಿ.',
        'Cashfree चेकआउट के लिए वैध 10-अंकीय भारतीय मोबाइल नंबर (6-9 से शुरू) दर्ज करें।'
      ),
      code: 'INVALID_CUSTOMER_PHONE',
    });
  }

  const cleanEmail =
    typeof customerEmail === 'string' && customerEmail.trim()
      ? customerEmail.trim().slice(0, 100)
      : undefined;
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Enter a valid customer email address or leave the email field blank.',
        'ಮಾನ್ಯ ಗ್ರಾಹಕ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ ಅಥವಾ ಇಮೇಲ್ ಕ್ಷೇತ್ರವನ್ನು ಖಾಲಿ ಬಿಡಿ.',
        'मान्य ग्राहक ईमेल पता दर्ज करें या ईमेल फ़ील्ड खाली छोड़ दें।'
      ),
      code: 'INVALID_CUSTOMER_EMAIL',
    });
  }

  const creds = getCashfreeCredentials();
  if (!creds) {
    return res.status(500).json({
      error: srvMsg(
        lang,
        'Cashfree Sandbox credentials (CASHFREE_APP_ID and CASHFREE_SECRET_KEY) are not configured on the server. Add them in Settings > Secrets to open Cashfree Test Checkout.',
        'ಸರ್ವರ್‌ನಲ್ಲಿ Cashfree ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ ಕ್ರೆಡೆನ್ಶಿಯಲ್‌ಗಳನ್ನು (CASHFREE_APP_ID ಮತ್ತು CASHFREE_SECRET_KEY) ಕಾನ್ಫಿಗರ್ ಮಾಡಲಾಗಿಲ್ಲ.',
        'सर्वर पर Cashfree सैंडबॉक्स क्रेडेंशियल (CASHFREE_APP_ID और CASHFREE_SECRET_KEY) कॉन्फ़िगर नहीं हैं।'
      ),
      code: 'CASHFREE_NOT_CONFIGURED',
    });
  }

  const numericAmount = Number(Number(amount).toFixed(2));
  const orderId = `FS_CF_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const cleanCustomerName =
    typeof customerName === 'string' && customerName.trim()
      ? customerName.trim().slice(0, 80)
      : 'FinShield Sandbox User';
  const customerId = `fs_cust_${crypto
    .createHash('sha256')
    .update(normalizedPhone)
    .digest('hex')
    .slice(0, 16)}`;

  const httpsOrigin = resolveSafeHttpsOrigin(req);
  const orderMeta: Record<string, string> = {};
  if (httpsOrigin) {
    orderMeta.return_url = `${httpsOrigin}/?cf_order_id={order_id}`;
    orderMeta.notify_url = `${httpsOrigin}/api/cashfree/webhook`;
  }

  const cashfreePayload: Record<string, unknown> = {
    order_id: orderId,
    order_amount: numericAmount,
    order_currency: 'INR',
    customer_details: {
      customer_id: customerId,
      customer_phone: normalizedPhone,
      customer_name: cleanCustomerName,
      ...(cleanEmail ? { customer_email: cleanEmail } : {}),
    },
    ...(Object.keys(orderMeta).length > 0 ? { order_meta: orderMeta } : {}),
    order_note: `FinShield Secure Pay screening passed for ${deterministicCheck.cleanUpiId}`.slice(
      0,
      200
    ),
  };

  try {
    const cfRes = await fetch(`${creds.apiBase}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': CASHFREE_API_VERSION,
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
      },
      body: JSON.stringify(cashfreePayload),
    });

    const cfData: any = await cfRes.json().catch(() => ({}));
    if (!cfRes.ok || !cfData?.payment_session_id) {
      console.error('Cashfree create order error:', cfRes.status, cfData?.message || cfData?.code);
      const isAuthFailure = cfRes.status === 401 || cfRes.status === 403;
      const safeCfStatus =
        cfRes.status === 403
          ? 401
          : cfRes.status >= 400 && cfRes.status < 500
            ? cfRes.status
            : 500;
      return res.status(safeCfStatus).json({
        error: isAuthFailure
          ? srvMsg(
              lang,
              `Cashfree ${creds.environment === 'sandbox' ? 'Sandbox' : 'Production'} authentication failed. Ensure CASHFREE_APP_ID and CASHFREE_SECRET_KEY in Settings > Secrets match your Cashfree ${creds.environment} keys.`,
              `Cashfree ${creds.environment === 'sandbox' ? 'ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್' : 'ಪ್ರೊಡಕ್ಷನ್'} ದೃಢೀಕರಣ ವಿಫಲವಾಗಿದೆ. CASHFREE_APP_ID ಮತ್ತು CASHFREE_SECRET_KEY ಪರಿಶೀಲಿಸಿ.`,
              `Cashfree ${creds.environment === 'sandbox' ? 'सैंडबॉक्स' : 'प्रोडक्शन'} प्रमाणीकरण विफल रहा। CASHFREE_APP_ID और CASHFREE_SECRET_KEY की जांच करें।`
            )
          : cfData?.message ||
            srvMsg(
              lang,
              'Cashfree rejected the order creation request. Verify your Cashfree credentials in Settings > Secrets.',
              'Cashfree ಆದೇಶ ರಚನೆ ವಿನಂತಿಯನ್ನು ತಿರಸ್ಕರಿಸಿದೆ. ನಿಮ್ಮ Cashfree ಕ್ರೆಡೆನ್ಶಿಯಲ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
              'Cashfree ने ऑर्डर बनाने के अनुरोध को अस्वीकार कर दिया। अपने Cashfree क्रेडेंशियल सत्यापित करें।'
            ),
        code: cfData?.code || 'CASHFREE_ORDER_ERROR',
      });
    }

    const nowIso = new Date().toISOString();
    const resolvedOrderId = String(cfData.order_id || orderId);
    const resolvedCfOrderId = cfData.cf_order_id ? String(cfData.cf_order_id) : undefined;
    const resolvedScore = Number.isFinite(Number(riskScore))
      ? Math.max(0, Math.min(100, Math.round(Number(riskScore))))
      : deterministicCheck.deterministicScore;
    const resolvedClassification =
      verdict === 'Suspicious' ? 'Suspicious' : 'Low Risk';
    const cleanRecipName =
      typeof recipientName === 'string' && recipientName.trim()
        ? recipientName.trim().slice(0, 100)
        : undefined;
    const cleanPayNote =
      typeof transactionNote === 'string' && transactionNote.trim()
        ? transactionNote.trim().slice(0, 140)
        : undefined;

    const statusMsgLocalized = srvMsg(
      lang,
      'Cashfree order created on server. Awaiting hosted checkout completion and server-side verification.',
      'ಸರ್ವರ್‌ನಲ್ಲಿ Cashfree ಆದೇಶವನ್ನು ರಚಿಸಲಾಗಿದೆ. ಹೋಸ್ಟ್ ಮಾಡಿದ ಚೆಕ್‌ಔಟ್ ಪೂರ್ಣಗೊಳ್ಳಲು ಮತ್ತು ಸರ್ವರ್ ಪರಿಶೀಲನೆಗೆ ಕಾಯಲಾಗುತ್ತಿದೆ.',
      'सर्वर पर Cashfree ऑर्डर बन गया है। होस्टेड चेकआउट पूर्ण होने और सर्वर-साइड सत्यापन की प्रतीक्षा है।'
    );

    const dbRecord = upsertCashfreePaymentRecordInDb({
      paymentRecordId: typeof paymentRecordId === 'string' ? paymentRecordId.trim() : undefined,
      userId: activeSession.userId,
      providerOrderId: resolvedOrderId,
      cfOrderId: resolvedCfOrderId,
      recipientUpiId: deterministicCheck.effectiveVpa,
      recipientName: cleanRecipName,
      amount: numericAmount,
      paymentNote: cleanPayNote,
      riskScore: resolvedScore,
      riskClassification: resolvedClassification,
      paymentStatus: 'Awaiting Payment',
      statusMessage: statusMsgLocalized,
      serverVerified: false,
      webhookVerified: false,
    });

    const storedRecord: CashfreeStoredOrder = {
      orderId: resolvedOrderId,
      userId: activeSession.userId,
      paymentRecordId: dbRecord?.id,
      cfOrderId: resolvedCfOrderId,
      amount: numericAmount,
      currency: 'INR',
      upiId: deterministicCheck.cleanUpiId,
      recipientName: cleanRecipName,
      transactionNote: cleanPayNote,
      riskScore: resolvedScore,
      riskClassification: resolvedClassification,
      status: 'Awaiting Payment',
      cashfreeOrderStatus: String(cfData.order_status || 'ACTIVE'),
      paymentMessage: statusMsgLocalized,
      serverVerified: false,
      webhookVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    cashfreeOrdersStore.set(storedRecord.orderId, storedRecord);
    persistCashfreeDb();

    return res.json({
      paymentRecordId: dbRecord?.id,
      orderId: storedRecord.orderId,
      cfOrderId: storedRecord.cfOrderId || '',
      paymentSessionId: String(cfData.payment_session_id),
      payment_session_id: String(cfData.payment_session_id),
      orderStatus: storedRecord.cashfreeOrderStatus,
      amount: numericAmount,
      currency: 'INR',
      environment: creds.environment,
    });
  } catch (err: any) {
    console.error('Cashfree create order network error:', err);
    return res.status(500).json({
      error: srvMsg(
        lang,
        'Unable to reach Cashfree Sandbox API right now. Please retry in a moment.',
        'ಪ್ರಸ್ತುತ Cashfree ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ API ಅನ್ನು ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
        'अभी Cashfree सैंडबॉक्स API तक पहुंचना संभव नहीं है। कृपया कुछ क्षण बाद पुनः प्रयास करें।'
      ),
      code: 'CASHFREE_NETWORK_ERROR',
    });
  }
});

// Verify payment status directly with Cashfree backend API (scoped to owning session)
app.get('/api/cashfree/verify-order/:orderId', async (req: Request, res: Response) => {
  const lang = extractRequestLanguage(req);
  const activeSession = requireSession(req, res);
  if (!activeSession) return;

  const orderId = String(req.params.orderId || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) {
    return res.status(400).json({
      error: srvMsg(
        lang,
        'Invalid Cashfree order ID format.',
        'ಅಮಾನ್ಯ Cashfree ಆದೇಶ ID ಸ್ವರೂಪ.',
        'अमान्य Cashfree ऑर्डर ID प्रारूप।'
      ),
      code: 'INVALID_ORDER_ID',
    });
  }

  const existingDbRow = getPaymentRecordRowByProviderOrderId(orderId);
  const existing = cashfreeOrdersStore.get(orderId);
  const ownerId = existingDbRow?.user_id || existing?.userId;
  if (ownerId && ownerId !== activeSession.userId) {
    return res.status(403).json({
      error: srvMsg(
        lang,
        'Access denied: you can only verify your own Cashfree orders.',
        'ಪ್ರವೇಶ ನಿರಾಕರಿಸಲಾಗಿದೆ: ನೀವು ನಿಮ್ಮ ಸ್ವಂತ Cashfree ಆದೇಶಗಳನ್ನು ಮಾತ್ರ ಪರಿಶೀಲಿಸಬಹುದು.',
        'पहुंच अस्वीकृत: आप केवल अपने स्वयं के Cashfree ऑर्डर सत्यापित कर सकते हैं।'
      ),
      code: 'FORBIDDEN',
    });
  }

  const creds = getCashfreeCredentials();
  if (!creds) {
    return res.status(500).json({
      error: srvMsg(
        lang,
        'Cashfree credentials (CASHFREE_APP_ID and CASHFREE_SECRET_KEY) are not configured on the server.',
        'ಸರ್ವರ್‌ನಲ್ಲಿ Cashfree ಕ್ರೆಡೆನ್ಶಿಯಲ್‌ಗಳನ್ನು (CASHFREE_APP_ID ಮತ್ತು CASHFREE_SECRET_KEY) ಕಾನ್ಫಿಗರ್ ಮಾಡಲಾಗಿಲ್ಲ.',
        'सर्वर पर Cashfree क्रेडेंशियल (CASHFREE_APP_ID और CASHFREE_SECRET_KEY) कॉन्फ़िगर नहीं हैं।'
      ),
      code: 'CASHFREE_NOT_CONFIGURED',
    });
  }

  try {
    const headers = {
      Accept: 'application/json',
      'x-api-version': CASHFREE_API_VERSION,
      'x-client-id': creds.appId,
      'x-client-secret': creds.secretKey,
    };

    const [orderRes, paymentsRes] = await Promise.all([
      fetch(`${creds.apiBase}/orders/${encodeURIComponent(orderId)}`, {
        method: 'GET',
        headers,
      }),
      fetch(`${creds.apiBase}/orders/${encodeURIComponent(orderId)}/payments`, {
        method: 'GET',
        headers,
      }),
    ]);

    const orderData: any = await orderRes.json().catch(() => ({}));
    if (!orderRes.ok) {
      return res.status(orderRes.status === 404 ? 404 : 500).json({
        error:
          orderData?.message ||
          srvMsg(
            lang,
            `Unable to verify Cashfree order "${orderId}" directly with Cashfree.`,
            `Cashfree ಆದೇಶ "${orderId}" ಅನ್ನು ನೇರವಾಗಿ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.`,
            `Cashfree ऑर्डर "${orderId}" को सीधे सत्यापित करने में असमर्थ।`
          ),
        code: orderData?.code || 'CASHFREE_VERIFY_ERROR',
      });
    }

    const paymentsJson: any = paymentsRes.ok ? await paymentsRes.json().catch(() => []) : [];
    const paymentsList = Array.isArray(paymentsJson) ? paymentsJson : [];

    const mapped = mapCashfreeOrderAndPaymentsStatus(orderData.order_status, paymentsList, lang);

    // Preserve verified webhook terminal status if Cashfree API has not yet propagated it
    const finalStatus: CashfreeMappedStatus =
      mapped.status === 'Successful' ||
      (existing?.webhookVerified && existing.status === 'Successful') ||
      (existingDbRow?.webhook_verified === 1 && existingDbRow.payment_status === 'Successful')
        ? 'Successful'
        : mapped.status === 'Cancelled' ||
            (existing?.webhookVerified && existing.status === 'Cancelled') ||
            (existingDbRow?.webhook_verified === 1 && existingDbRow.payment_status === 'Cancelled')
          ? 'Cancelled'
          : mapped.status === 'Failed' ||
              (existing?.webhookVerified && existing.status === 'Failed') ||
              (existingDbRow?.webhook_verified === 1 && existingDbRow.payment_status === 'Failed')
            ? 'Failed'
            : mapped.status;

    const nowIso = new Date().toISOString();
    const resolvedUpi =
      existingDbRow?.recipient_upi_id || existing?.upiId || 'cashfree-checkout@upi';
    const resolvedName =
      existingDbRow?.recipient_name || existing?.recipientName || undefined;
    const resolvedNote =
      existingDbRow?.payment_note || existing?.transactionNote || undefined;
    const resolvedScore = existingDbRow?.risk_score ?? existing?.riskScore ?? 10;
    const resolvedClass =
      existingDbRow?.risk_classification === 'Suspicious' ||
      existing?.riskClassification === 'Suspicious'
        ? 'Suspicious'
        : 'Low Risk';

    const dbUpdated = upsertCashfreePaymentRecordInDb({
      userId: activeSession.userId,
      providerOrderId: String(orderData.order_id || orderId),
      cfOrderId: orderData.cf_order_id ? String(orderData.cf_order_id) : existing?.cfOrderId,
      cfPaymentId: mapped.cfPaymentId || existing?.cfPaymentId,
      providerPaymentMethod: mapped.paymentMethod || existing?.paymentMethod,
      recipientUpiId: resolvedUpi,
      recipientName: resolvedName,
      amount: Number(orderData.order_amount ?? existing?.amount ?? existingDbRow?.amount ?? 0),
      paymentNote: resolvedNote,
      riskScore: resolvedScore,
      riskClassification: resolvedClass,
      paymentStatus: finalStatus as PaymentLifecycleStatus,
      statusMessage: mapped.paymentMessage,
      serverVerified: true,
      webhookVerified: Boolean(existing?.webhookVerified || existingDbRow?.webhook_verified),
      webhookEventType: existing?.webhookEventType || existingDbRow?.webhook_event_type || undefined,
    });

    const updatedRecord: CashfreeStoredOrder = {
      orderId: String(orderData.order_id || orderId),
      userId: activeSession.userId,
      paymentRecordId: dbUpdated?.id || existing?.paymentRecordId,
      cfOrderId: orderData.cf_order_id ? String(orderData.cf_order_id) : existing?.cfOrderId,
      amount: Number(orderData.order_amount ?? existing?.amount ?? 0),
      currency: 'INR',
      upiId: resolvedUpi,
      recipientName: resolvedName,
      transactionNote: resolvedNote,
      riskScore: resolvedScore,
      riskClassification: resolvedClass,
      status: finalStatus,
      cashfreeOrderStatus: mapped.cashfreeOrderStatus,
      cfPaymentId: mapped.cfPaymentId || existing?.cfPaymentId,
      paymentMethod: mapped.paymentMethod || existing?.paymentMethod,
      paymentMessage: mapped.paymentMessage,
      serverVerified: true,
      webhookVerified: Boolean(existing?.webhookVerified || existingDbRow?.webhook_verified),
      webhookEventType: existing?.webhookEventType || existingDbRow?.webhook_event_type || undefined,
      createdAt: existing?.createdAt || dbUpdated?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    cashfreeOrdersStore.set(orderId, updatedRecord);
    persistCashfreeDb();

    return res.json({
      paymentRecordId: dbUpdated?.id,
      orderId: updatedRecord.orderId,
      cfOrderId: updatedRecord.cfOrderId || '',
      upiId: updatedRecord.upiId,
      recipientName: updatedRecord.recipientName,
      transactionNote: updatedRecord.transactionNote,
      status: updatedRecord.status,
      cashfreeOrderStatus: updatedRecord.cashfreeOrderStatus,
      cfPaymentId: updatedRecord.cfPaymentId,
      paymentMethod: updatedRecord.paymentMethod,
      paymentMessage: updatedRecord.paymentMessage,
      amount: updatedRecord.amount,
      currency: String(orderData.order_currency || 'INR'),
      serverVerified: updatedRecord.serverVerified,
      webhookVerified: updatedRecord.webhookVerified,
      webhookEventType: updatedRecord.webhookEventType,
      verifiedAt: updatedRecord.updatedAt,
      environment: creds.environment,
    });
  } catch (err: any) {
    console.error('Cashfree verify order network error:', err);
    return res.status(500).json({
      error: srvMsg(
        lang,
        'Network error while verifying order status with Cashfree.',
        'Cashfree ಜೊತೆ ಆದೇಶ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸುವಾಗ ನೆಟ್‌ವರ್ಕ್ ದೋಷ.',
        'Cashfree के साथ ऑर्डर स्थिति सत्यापित करते समय नेटवर्क त्रुटि।'
      ),
      code: 'CASHFREE_NETWORK_ERROR',
    });
  }
});

// Cashfree Webhook Receiver with HMAC-SHA256 Signature Verification
app.post('/api/cashfree/webhook', (req: Request, res: Response) => {
  const creds = getCashfreeCredentials();
  const webhookSecret = process.env.CASHFREE_WEBHOOK_SECRET?.trim() || creds?.secretKey || '';
  if (!webhookSecret) {
    return res.status(500).json({
      error: 'Cashfree webhook secret is not configured on the server.',
      code: 'CASHFREE_NOT_CONFIGURED',
    });
  }

  const signatureHeader = req.headers['x-webhook-signature'];
  const timestampHeader = req.headers['x-webhook-timestamp'];
  const rawBody = (req as RequestWithRawBody).rawBody;

  if (
    typeof signatureHeader !== 'string' ||
    !signatureHeader.trim() ||
    typeof timestampHeader !== 'string' ||
    !timestampHeader.trim() ||
    typeof rawBody !== 'string'
  ) {
    return res.status(401).json({
      error: 'Missing Cashfree webhook signature headers or raw payload.',
      code: 'WEBHOOK_SIGNATURE_MISSING',
    });
  }

  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestampHeader}${rawBody}`)
    .digest('base64');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const receivedBuf = Buffer.from(signatureHeader.trim(), 'utf8');

  if (
    expectedBuf.length !== receivedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, receivedBuf)
  ) {
    return res.status(401).json({
      error: 'Invalid Cashfree webhook signature.',
      code: 'WEBHOOK_SIGNATURE_INVALID',
    });
  }

  const event = req.body ?? {};
  const eventType = String(event?.type || '');
  const orderInfo = event?.data?.order || {};
  const paymentInfo = event?.data?.payment || {};
  const orderId = typeof orderInfo?.order_id === 'string' ? orderInfo.order_id.trim() : '';

  if (orderId && /^[A-Za-z0-9_-]{6,64}$/.test(orderId)) {
    const paymentStatus = String(paymentInfo?.payment_status || '').toUpperCase();
    let mappedStatus: CashfreeMappedStatus = 'Pending Verification';

    if (eventType === 'PAYMENT_SUCCESS_WEBHOOK' || paymentStatus === 'SUCCESS') {
      mappedStatus = 'Successful';
    } else if (
      eventType === 'PAYMENT_USER_DROPPED_WEBHOOK' ||
      paymentStatus === 'USER_DROPPED' ||
      paymentStatus === 'CANCELLED'
    ) {
      mappedStatus = 'Cancelled';
    } else if (
      eventType === 'PAYMENT_FAILED_WEBHOOK' ||
      paymentStatus === 'FAILED'
    ) {
      mappedStatus = 'Failed';
    }

    const existing = cashfreeOrdersStore.get(orderId);
    const existingDbRow = getPaymentRecordRowByProviderOrderId(orderId);
    const nowIso = new Date().toISOString();
    const webhookMsg =
      typeof paymentInfo?.payment_message === 'string' && paymentInfo.payment_message.trim()
        ? paymentInfo.payment_message.trim()
        : `Verified Cashfree webhook (${eventType || paymentStatus}).`;
    const resolvedPaymentGroup = paymentInfo?.payment_group
      ? String(paymentInfo.payment_group).toUpperCase()
      : existing?.paymentMethod || existingDbRow?.provider_payment_method || undefined;
    const resolvedCfPaymentId = paymentInfo?.cf_payment_id
      ? String(paymentInfo.cf_payment_id)
      : existing?.cfPaymentId || existingDbRow?.cf_payment_id || undefined;
    const resolvedAmount = Number(
      orderInfo?.order_amount ?? paymentInfo?.payment_amount ?? existing?.amount ?? existingDbRow?.amount ?? 0
    );

    upsertCashfreePaymentRecordInDb({
      userId: existingDbRow?.user_id || existing?.userId,
      providerOrderId: orderId,
      cfOrderId: existing?.cfOrderId || existingDbRow?.cf_order_id || undefined,
      cfPaymentId: resolvedCfPaymentId,
      providerPaymentMethod: resolvedPaymentGroup,
      recipientUpiId: existingDbRow?.recipient_upi_id || existing?.upiId || 'cashfree-checkout@upi',
      recipientName: existingDbRow?.recipient_name || existing?.recipientName || undefined,
      amount: resolvedAmount,
      paymentNote: existingDbRow?.payment_note || existing?.transactionNote || undefined,
      riskScore: existingDbRow?.risk_score ?? existing?.riskScore ?? 10,
      riskClassification:
        existingDbRow?.risk_classification === 'Suspicious' ||
        existing?.riskClassification === 'Suspicious'
          ? 'Suspicious'
          : 'Low Risk',
      paymentStatus: mappedStatus as PaymentLifecycleStatus,
      statusMessage: webhookMsg,
      serverVerified: mappedStatus === 'Successful' || Boolean(existing?.serverVerified || existingDbRow?.server_verified),
      webhookVerified: true,
      webhookEventType: eventType || undefined,
    });

    cashfreeOrdersStore.set(orderId, {
      orderId,
      userId: existing?.userId || existingDbRow?.user_id,
      paymentRecordId: existing?.paymentRecordId || existingDbRow?.id,
      cfOrderId: existing?.cfOrderId,
      amount: resolvedAmount,
      currency: 'INR',
      upiId: existing?.upiId || existingDbRow?.recipient_upi_id || 'cashfree-checkout@upi',
      recipientName: existing?.recipientName || existingDbRow?.recipient_name || undefined,
      transactionNote: existing?.transactionNote || existingDbRow?.payment_note || undefined,
      status: mappedStatus,
      cashfreeOrderStatus:
        mappedStatus === 'Successful'
          ? 'PAID'
          : mappedStatus === 'Cancelled'
            ? paymentStatus || 'CANCELLED'
            : mappedStatus === 'Failed'
              ? paymentStatus || 'FAILED'
              : existing?.cashfreeOrderStatus || 'ACTIVE',
      cfPaymentId: resolvedCfPaymentId,
      paymentMethod: resolvedPaymentGroup,
      paymentMessage: webhookMsg,
      serverVerified: Boolean(existing?.serverVerified),
      webhookVerified: true,
      webhookEventType: eventType || undefined,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    });
    persistCashfreeDb();
  }

  return res.status(200).json({
    received: true,
    verified: true,
    orderId: orderId || null,
  });
});

// =============================================================================
// Incident Center Persistent Server Store (/api/incidents)
// =============================================================================
const INCIDENTS_DB_FILE = path.join(CASHFREE_DB_DIR, 'incidents.json');

const DEFAULT_SERVER_INCIDENTS = [
  {
    id: 'inc-9901',
    caseNumber: 'CASE-2026-0811',
    title: 'Bank KYC Deactivation Smishing Campaign',
    source: 'Message Scanner',
    riskLevel: 'Critical',
    riskScore: 94,
    status: 'Under Review',
    summary:
      'SMS claiming immediate HDFC NetBanking suspension unless user clicks deceptive non-bank link to submit Aadhaar and OTP.',
    rawDataSnippet:
      'Urgent: Your HDFC bank account #9821 will be blocked today due to expired KYC. Update immediately at http://hdfc-kyc-portal.xyz',
    detectedIndicators: ['Urgency & Coercion', 'Bank Impersonation', 'High-Risk .xyz TLD'],
    recommendedActions: [
      'Report sender ID to national phishing registry',
      'Request domain registrar takedown for hdfc-kyc-portal.xyz',
      'Alert internal retail banking fraud team',
    ],
    notes: [
      {
        id: 'note-1',
        text: 'Multiple regional customers reported receiving identical SMS from unassigned shortcode.',
        createdAt: '2026-10-16T14:20:00Z',
        author: 'Security Analyst R. Menon',
      },
    ],
    createdAt: '2026-10-16T14:10:00Z',
    updatedAt: '2026-10-16T15:30:00Z',
  },
  {
    id: 'inc-9902',
    caseNumber: 'CASE-2026-0812',
    title: 'High-Velocity Nocturnal Mule Transfers',
    source: 'Transaction CSV',
    riskLevel: 'High',
    riskScore: 82,
    status: 'New',
    summary:
      'Batch CSV detected 4 consecutive UPI collect debits of ₹99,990 each executed within 6 minutes at 02:14 AM.',
    rawDataSnippet:
      'TXN-90412 through TXN-90414: Rapid sequence to recipient MULE-9912 during off-hours window.',
    detectedIndicators: ['Velocity Anomaly (< 2 min gap)', 'Threshold Structuring (₹99,990)', 'Off-Hours Window'],
    recommendedActions: [
      'Temporarily restrict outgoing transfers on sender account ACC-8839',
      'Cross-reference recipient VPA against cybercrime mule database',
    ],
    notes: [],
    createdAt: '2026-10-16T18:45:00Z',
    updatedAt: '2026-10-16T18:45:00Z',
  },
  {
    id: 'inc-9903',
    caseNumber: 'CASE-2026-0813',
    title: 'Fake Cashback Portal Phishing URL',
    source: 'URL Scanner',
    riskLevel: 'Critical',
    riskScore: 91,
    status: 'Resolved',
    summary:
      'Deceptive URL masquerading as official Google Pay reward scratch card page to harvest UPI VPAs and PINs.',
    rawDataSnippet: 'http://gpay-scratch-reward99.buzz/claim-cashback.html',
    detectedIndicators: [
      'Insecure HTTP Protocol',
      'Disposable .buzz TLD',
      'Brand Impersonation (GPAY)',
      'Deceptive Keywords (cashback, claim)',
    ],
    recommendedActions: [
      'Submitted automated abuse report to hosting provider',
      'Blacklisted on local proxy filtering rules',
    ],
    notes: [
      {
        id: 'note-2',
        text: 'Host taken down by upstream registrar after automated abuse notice.',
        createdAt: '2026-10-16T22:00:00Z',
        author: 'Threat Intel Bot',
      },
    ],
    createdAt: '2026-10-16T19:10:00Z',
    updatedAt: '2026-10-16T22:00:00Z',
  },
  {
    id: 'inc-9904',
    caseNumber: 'CASE-2026-0814',
    title: 'Marketplace Used Furniture QR Code Reversal',
    source: 'UPI Assistant',
    riskLevel: 'High',
    riskScore: 78,
    status: 'False Positive',
    summary:
      'User queried an unverified QR payment for an online sale; determined to be a legitimate P2P vendor receipt upon secondary audit.',
    rawDataSnippet: 'Buyer requested QR scan for delivery fee settlement on standard store payment gateway.',
    detectedIndicators: ['Unusual Merchant Description'],
    recommendedActions: ['Marked as false positive after merchant registration check.'],
    notes: [
      {
        id: 'note-3',
        text: 'Customer verified store receipt with local physical outlet.',
        createdAt: '2026-10-17T00:15:00Z',
        author: 'Lead Auditor S. Rao',
      },
    ],
    createdAt: '2026-10-16T23:30:00Z',
    updatedAt: '2026-10-17T00:15:00Z',
  },
];

function readIncidentsDb(): any[] {
  try {
    if (!fs.existsSync(INCIDENTS_DB_FILE)) {
      persistIncidentsDb(DEFAULT_SERVER_INCIDENTS);
      return [...DEFAULT_SERVER_INCIDENTS];
    }
    const raw = fs.readFileSync(INCIDENTS_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...DEFAULT_SERVER_INCIDENTS];
  } catch (err) {
    console.error('Failed to read incidents DB:', err);
    return [...DEFAULT_SERVER_INCIDENTS];
  }
}

function persistIncidentsDb(list: any[]): void {
  try {
    if (!fs.existsSync(CASHFREE_DB_DIR)) {
      fs.mkdirSync(CASHFREE_DB_DIR, { recursive: true });
    }
    const tmpFile = `${INCIDENTS_DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmpFile, INCIDENTS_DB_FILE);
  } catch (err) {
    console.error('Failed to persist incidents DB:', err);
  }
}

const VALID_INCIDENT_SOURCES = new Set([
  'Message Scanner',
  'Transaction CSV',
  'URL Scanner',
  'UPI Assistant',
  'Screenshot OCR',
  'Manual Report',
  'FinShield Secure Pay',
]);

const VALID_RISK_LEVELS = new Set(['Low', 'Medium', 'High', 'Critical']);
const VALID_INCIDENT_STATUSES = new Set(['New', 'Under Review', 'Resolved', 'False Positive']);

function appendIncidentFromTrustedSource(input: AndroidIncidentInput) {
  const current = readIncidentsDb();
  const deterministicId = input.externalRef
    ? `inc-rt-${crypto.createHash('sha256').update(input.externalRef).digest('hex').slice(0, 12)}`
    : `inc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

  if (input.externalRef) {
    const existing = current.find((inc) => inc.id === deterministicId);
    if (existing) {
      return { incident: existing, created: false };
    }
  }

  const nowIso = new Date().toISOString();
  const caseIdSuffix = 815 + current.length;
  const newIncident = {
    id: deterministicId,
    caseNumber: `CASE-2026-${caseIdSuffix}`,
    title: input.title.trim().slice(0, 160),
    source: VALID_INCIDENT_SOURCES.has(input.source) ? input.source : 'Message Scanner',
    riskLevel: VALID_RISK_LEVELS.has(input.riskLevel) ? input.riskLevel : 'Medium',
    riskScore: Math.max(0, Math.min(100, Math.round(Number(input.riskScore) || 50))),
    status: 'New' as const,
    summary: input.summary.trim().slice(0, 2000),
    rawDataSnippet: input.rawDataSnippet.trim().slice(0, 5000),
    detectedIndicators: input.detectedIndicators.slice(0, 20),
    recommendedActions: input.recommendedActions.slice(0, 20),
    notes: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  persistIncidentsDb([newIncident, ...current]);
  return { incident: newIncident, created: true };
}

app.get('/api/incidents', (_req: Request, res: Response) => {
  const incidents = readIncidentsDb();
  return res.json({ incidents });
});

function redactIncidentSecrets(text: unknown, maxLen: number): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(
      /\b(otp|one[- ]time[- ]password|upi\s*pin|atm\s*pin|mpin|cvv|password|passcode)\s*[:=\-#]?\s*[A-Za-z0-9*]{3,18}\b/gi,
      '$1: [REDACTED]'
    )
    .trim()
    .slice(0, maxLen);
}

function sanitizeOptionalCaseReport(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const suspectedFileName = redactIncidentSecrets(obj.suspectedFileName, 180);
  const supportingFileName = redactIncidentSecrets(obj.supportingFileName, 180);
  const batchFingerprint = redactIncidentSecrets(obj.batchFingerprint, 120);
  if (!suspectedFileName) return undefined;

  const strList = (val: unknown, maxItems: number, maxStrLen: number) =>
    Array.isArray(val)
      ? val
          .map((item) => redactIncidentSecrets(item, maxStrLen))
          .filter((item) => item.length > 0)
          .slice(0, maxItems)
      : [];

  const suspiciousTransactions = Array.isArray(obj.suspiciousTransactions)
    ? obj.suspiciousTransactions
        .filter((item) => item && typeof item === 'object')
        .slice(0, 200)
        .map((item) => {
          const row = item as Record<string, unknown>;
          const amt = Number(row.amount);
          const score = Number(row.riskScore);
          const lvl = VALID_RISK_LEVELS.has(String(row.riskLevel))
            ? (String(row.riskLevel) as 'Low' | 'Medium' | 'High' | 'Critical')
            : 'High';
          return {
            transactionId: redactIncidentSecrets(row.transactionId, 80) || 'TXN-UNKNOWN',
            timestamp: redactIncidentSecrets(row.timestamp, 80) || 'N/A',
            accountId: redactIncidentSecrets(row.accountId, 80) || 'N/A',
            recipientId: redactIncidentSecrets(row.recipientId, 80) || 'N/A',
            ...(typeof row.upiId === 'string' && row.upiId.trim()
              ? { upiId: redactIncidentSecrets(row.upiId, 120) }
              : {}),
            ...(typeof row.utrRef === 'string' && row.utrRef.trim()
              ? { utrRef: redactIncidentSecrets(row.utrRef, 120) }
              : {}),
            ...(typeof row.bankChannel === 'string' && row.bankChannel.trim()
              ? { bankChannel: redactIncidentSecrets(row.bankChannel, 120) }
              : {}),
            amount: Number.isFinite(amt) && amt >= 0 ? Math.round(amt * 100) / 100 : 0,
            type: redactIncidentSecrets(row.type, 60) || 'UPI_TRANSFER',
            status: redactIncidentSecrets(row.status, 40) || 'FLAGGED',
            riskScore: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 60,
            riskLevel: lvl,
            fraudIndicators: strList(row.fraudIndicators, 20, 200),
            supportingEvidence: strList(row.supportingEvidence, 20, 300),
            matchedSupportingRow: Boolean(row.matchedSupportingRow),
          };
        })
    : [];

  const totalReviewedNum = Number(obj.totalTransactionsReviewed);
  const suspCountNum = Number(obj.suspiciousCount);
  const amountNum = Number(obj.suspectedFraudAmount);

  return {
    ...(batchFingerprint ? { batchFingerprint } : {}),
    suspectedFileName,
    ...(supportingFileName ? { supportingFileName } : {}),
    totalTransactionsReviewed: Number.isFinite(totalReviewedNum) && totalReviewedNum >= 0
      ? Math.round(totalReviewedNum)
      : suspiciousTransactions.length,
    suspiciousCount: Number.isFinite(suspCountNum) && suspCountNum >= 0
      ? Math.round(suspCountNum)
      : suspiciousTransactions.length,
    suspectedFraudAmount: Number.isFinite(amountNum) && amountNum >= 0
      ? Math.round(amountNum * 100) / 100
      : 0,
    dateRangeLabel: redactIncidentSecrets(obj.dateRangeLabel, 160) || 'Timestamp not specified',
    transactionIds: strList(obj.transactionIds, 200, 80),
    timestamps: strList(obj.timestamps, 200, 80),
    paymentReferences: strList(obj.paymentReferences, 200, 140),
    fraudIndicators: strList(obj.fraudIndicators, 50, 240),
    supportingEvidence: strList(obj.supportingEvidence, 50, 360),
    suspiciousTransactions,
    complainantNote: redactIncidentSecrets(obj.complainantNote, 2000),
    reportText: redactIncidentSecrets(obj.reportText, 24000),
    ...(obj.portalSubmissionStatus === 'Complaint Successfully Submitted' ||
    obj.portalSubmissionStatus === 'Ready for Official Submission'
      ? { portalSubmissionStatus: obj.portalSubmissionStatus }
      : {}),
    ...(typeof obj.portalReferenceNumber === 'string' && obj.portalReferenceNumber.trim()
      ? { portalReferenceNumber: redactIncidentSecrets(obj.portalReferenceNumber, 120) }
      : {}),
    ...(typeof obj.portalSubmittedAt === 'string' && obj.portalSubmittedAt.trim()
      ? { portalSubmittedAt: redactIncidentSecrets(obj.portalSubmittedAt, 80) }
      : {}),
  };
}

app.post('/api/incidents', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const title = redactIncidentSecrets(body.title, 160);
  const summary = redactIncidentSecrets(body.summary, 2000);
  const rawDataSnippet = redactIncidentSecrets(body.rawDataSnippet, 5000);
  const source = VALID_INCIDENT_SOURCES.has(body.source) ? body.source : 'Manual Report';
  const riskLevel = VALID_RISK_LEVELS.has(body.riskLevel) ? body.riskLevel : 'Medium';
  const numericScore = Number(body.riskScore);
  const riskScore = Number.isFinite(numericScore)
    ? Math.max(0, Math.min(100, Math.round(numericScore)))
    : 50;
  const status = VALID_INCIDENT_STATUSES.has(body.status) ? body.status : 'New';
  const sanitizedReport = sanitizeOptionalCaseReport(body.caseReport);
  const numericSuspectedAmount = Number(body.suspectedAmount);
  const suspectedAmount =
    Number.isFinite(numericSuspectedAmount) && numericSuspectedAmount >= 0
      ? Math.round(numericSuspectedAmount * 100) / 100
      : sanitizedReport
      ? sanitizedReport.suspectedFraudAmount
      : undefined;

  if (!title || !summary) {
    return res.status(400).json({
      error: 'Incident title and summary are required.',
      code: 'INVALID_INCIDENT_INPUT',
    });
  }

  const current = readIncidentsDb();
  if (sanitizedReport?.batchFingerprint) {
    const existing = current.find(
      (inc) => inc?.caseReport?.batchFingerprint === sanitizedReport.batchFingerprint
    );
    if (existing) {
      return res.status(200).json({ incident: existing, deduplicated: true });
    }
  }
  const nowIso = new Date().toISOString();
  const caseIdSuffix = 815 + current.length;
  const newIncident = {
    id: `inc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    caseNumber: `CASE-2026-${caseIdSuffix}`,
    title,
    source,
    riskLevel,
    riskScore,
    status,
    ...(suspectedAmount !== undefined ? { suspectedAmount } : {}),
    ...(sanitizedReport ? { caseReport: sanitizedReport } : {}),
    summary,
    rawDataSnippet: rawDataSnippet || summary,
    detectedIndicators: Array.isArray(body.detectedIndicators)
      ? body.detectedIndicators
          .map((i: unknown) => redactIncidentSecrets(i, 200))
          .filter((i: string) => i.length > 0)
          .slice(0, 30)
      : [],
    recommendedActions: Array.isArray(body.recommendedActions)
      ? body.recommendedActions
          .map((a: unknown) => redactIncidentSecrets(a, 300))
          .filter((a: string) => a.length > 0)
          .slice(0, 20)
      : [],
    notes: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const updated = [newIncident, ...current];
  persistIncidentsDb(updated);
  return res.status(201).json({ incident: newIncident });
});

app.patch('/api/incidents/:id/status', (req: Request, res: Response) => {
  const id = String(req.params.id || '').trim();
  const status = req.body?.status;
  if (!VALID_INCIDENT_STATUSES.has(status)) {
    return res.status(400).json({
      error: 'Invalid incident status value.',
      code: 'INVALID_STATUS',
    });
  }

  const current = readIncidentsDb();
  const idx = current.findIndex((inc) => inc.id === id);
  if (idx === -1) {
    return res.status(404).json({
      error: 'Incident not found.',
      code: 'INCIDENT_NOT_FOUND',
    });
  }

  current[idx].status = status;
  current[idx].updatedAt = new Date().toISOString();
  persistIncidentsDb(current);
  return res.json({ incident: current[idx] });
});

app.post('/api/incidents/:id/notes', (req: Request, res: Response) => {
  const id = String(req.params.id || '').trim();
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1500) : '';
  const author =
    typeof req.body?.author === 'string' && req.body.author.trim()
      ? req.body.author.trim().slice(0, 80)
      : 'Analyst User';

  if (!text) {
    return res.status(400).json({
      error: 'Note text is required.',
      code: 'INVALID_NOTE',
    });
  }

  const current = readIncidentsDb();
  const idx = current.findIndex((inc) => inc.id === id);
  if (idx === -1) {
    return res.status(404).json({
      error: 'Incident not found.',
      code: 'INCIDENT_NOT_FOUND',
    });
  }

  const note = {
    id: `note-${Date.now()}`,
    text,
    createdAt: new Date().toISOString(),
    author,
  };

  if (!Array.isArray(current[idx].notes)) {
    current[idx].notes = [];
  }
  current[idx].notes.push(note);
  current[idx].updatedAt = new Date().toISOString();
  persistIncidentsDb(current);
  return res.json({ incident: current[idx] });
});

// =============================================================================
// Authorised National Cyber Crime Reporting Portal Integration Check & Submission
// =============================================================================
function isSafeAuthorisedPortalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getAuthorisedPortalConfig() {
  const apiUrl = (process.env.CYBERCRIME_PORTAL_API_URL || '').trim();
  const apiKey = (process.env.CYBERCRIME_PORTAL_API_KEY || '').trim();
  const configured = Boolean(apiUrl && apiKey && isSafeAuthorisedPortalUrl(apiUrl));
  return { configured, apiUrl, apiKey };
}

app.get('/api/cybercrime-portal/status', (_req: Request, res: Response) => {
  const { configured } = getAuthorisedPortalConfig();
  return res.json({
    configured,
    portalName: 'National Cyber Crime Reporting Portal',
    officialUrl: 'https://cybercrime.gov.in/',
  });
});

app.post('/api/cybercrime-portal/submit', async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const title = redactIncidentSecrets(body.title, 160);
  const summary = redactIncidentSecrets(body.summary, 2000);
  const rawDataSnippet = redactIncidentSecrets(body.rawDataSnippet, 5000);
  const riskLevel = VALID_RISK_LEVELS.has(body.riskLevel) ? body.riskLevel : 'High';
  const numericScore = Number(body.riskScore);
  const riskScore = Number.isFinite(numericScore)
    ? Math.max(0, Math.min(100, Math.round(numericScore)))
    : 65;

  const sanitizedReport = sanitizeOptionalCaseReport(body.caseReport);
  if (!title || !summary || !sanitizedReport) {
    return res.status(400).json({
      error: 'Valid complaint draft details and analyzed CSV summary are required.',
      code: 'INVALID_COMPLAINT_DRAFT',
    });
  }

  const numericSuspectedAmount = Number(body.suspectedAmount);
  const suspectedAmount =
    Number.isFinite(numericSuspectedAmount) && numericSuspectedAmount >= 0
      ? Math.round(numericSuspectedAmount * 100) / 100
      : sanitizedReport.suspectedFraudAmount;

  const detectedIndicators = Array.isArray(body.detectedIndicators)
    ? body.detectedIndicators
        .map((i: unknown) => redactIncidentSecrets(i, 200))
        .filter((i: string) => i.length > 0)
        .slice(0, 30)
    : [];

  const recommendedActions = Array.isArray(body.recommendedActions)
    ? body.recommendedActions
        .map((a: unknown) => redactIncidentSecrets(a, 300))
        .filter((a: string) => a.length > 0)
        .slice(0, 20)
    : [];

  const { configured, apiUrl, apiKey } = getAuthorisedPortalConfig();
  const nowIso = new Date().toISOString();

  const upsertDraftIncident = (
    portalStatus: 'Ready for Official Submission' | 'Complaint Successfully Submitted',
    portalRef?: string,
    portalSubmittedAt?: string
  ) => {
    const current = readIncidentsDb();
    const reportPayload = {
      ...sanitizedReport,
      portalSubmissionStatus: portalStatus,
      ...(portalRef ? { portalReferenceNumber: portalRef } : {}),
      ...(portalSubmittedAt ? { portalSubmittedAt } : {}),
    };

    if (sanitizedReport.batchFingerprint) {
      const existingIdx = current.findIndex(
        (inc) => inc?.caseReport?.batchFingerprint === sanitizedReport.batchFingerprint
      );
      if (existingIdx !== -1) {
        current[existingIdx] = {
          ...current[existingIdx],
          title,
          riskLevel,
          riskScore,
          suspectedAmount,
          summary,
          rawDataSnippet: rawDataSnippet || summary,
          detectedIndicators,
          recommendedActions,
          status:
            portalStatus === 'Complaint Successfully Submitted'
              ? 'Under Review'
              : current[existingIdx].status,
          caseReport: reportPayload,
          updatedAt: nowIso,
        };
        persistIncidentsDb(current);
        return current[existingIdx];
      }
    }

    const caseIdSuffix = 815 + current.length;
    const created = {
      id: `inc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      caseNumber: `CASE-2026-${caseIdSuffix}`,
      title,
      source: 'Transaction CSV' as const,
      riskLevel,
      riskScore,
      status:
        portalStatus === 'Complaint Successfully Submitted'
          ? ('Under Review' as const)
          : ('New' as const),
      suspectedAmount,
      caseReport: reportPayload,
      summary,
      rawDataSnippet: rawDataSnippet || summary,
      detectedIndicators,
      recommendedActions,
      notes: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    persistIncidentsDb([created, ...current]);
    return created;
  };

  if (!configured) {
    const draftIncident = upsertDraftIncident('Ready for Official Submission');
    return res.status(200).json({
      submitted: false,
      configured: false,
      status: 'Ready for Official Submission',
      incident: draftIncident,
      officialUrl: 'https://cybercrime.gov.in/',
      message:
        'No authorised National Cyber Crime Reporting Portal API is configured. Complaint saved as a ready-to-submit draft in your Case History; you must complete final submission on https://cybercrime.gov.in/.',
    });
  }

  try {
    const portalResponse = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        title,
        summary,
        suspectedAmount,
        riskLevel,
        riskScore,
        transactionIds: sanitizedReport.transactionIds,
        paymentReferences: sanitizedReport.paymentReferences,
        fraudIndicators: sanitizedReport.fraudIndicators,
        supportingEvidence: sanitizedReport.supportingEvidence,
        suspiciousTransactions: sanitizedReport.suspiciousTransactions,
        dateRangeLabel: sanitizedReport.dateRangeLabel,
        complainantNote: sanitizedReport.complainantNote,
      }),
      signal: AbortSignal.timeout(12000),
    });

    const portalData = await portalResponse.json().catch(() => ({} as Record<string, unknown>));
    const rawRef =
      portalData?.referenceNumber ??
      portalData?.acknowledgementNumber ??
      portalData?.complaintId ??
      portalData?.referenceId ??
      portalData?.reference_number;
    const submissionReference =
      typeof rawRef === 'string' && rawRef.trim().length > 0 ? rawRef.trim().slice(0, 120) : '';

    if (portalResponse.ok && submissionReference) {
      const submittedIncident = upsertDraftIncident(
        'Complaint Successfully Submitted',
        submissionReference,
        nowIso
      );
      return res.status(200).json({
        submitted: true,
        configured: true,
        status: 'Complaint Successfully Submitted',
        submissionReference,
        submittedAt: nowIso,
        incident: submittedIncident,
        message: 'Complaint Successfully Submitted via authorised portal API.',
      });
    }

    const fallbackDraft = upsertDraftIncident('Ready for Official Submission');
    return res.status(502).json({
      submitted: false,
      configured: true,
      status: 'Ready for Official Submission',
      incident: fallbackDraft,
      officialUrl: 'https://cybercrime.gov.in/',
      error:
        'Authorised portal API did not return a confirmed submission reference. Your complaint has been saved as a ready-to-submit draft.',
    });
  } catch (err: any) {
    console.error('Cybercrime portal API submission failed:', err?.message || err);
    const fallbackDraft = upsertDraftIncident('Ready for Official Submission');
    return res.status(502).json({
      submitted: false,
      configured: true,
      status: 'Ready for Official Submission',
      incident: fallbackDraft,
      officialUrl: 'https://cybercrime.gov.in/',
      error:
        'Unable to reach authorised portal API. Your complaint has been saved as a ready-to-submit draft.',
    });
  }
});

// Secure Payment Records REST API (SQLite + Session Access Control)
app.use('/api/payments', paymentsRouter);

// Help Center REST API (Complaints, Reviews, Support Requests)
app.use('/api/help-center', helpCenterRouter);

// Scam Awareness Video Library REST API (Per-User Progress, Quizzes, Availability Check)
app.use('/api/video-library', videoLibraryRouter);

// Cybercrime Incident Reporting & Anonymised Community Awareness API
app.use('/api/cybercrime-reports', cybercrimeReportRouter);

// Cybersecurity Case Management System REST API (Persistent SQLite CybersecurityCases)
app.use('/api/cybersecurity-cases', cybersecurityCasesRouter);

// Real-Time Protection REST API (Master Status, Integrations, Companion Ingest, Threat Alerts)
app.use('/api/protection', realTimeProtectionRouter);

// Dedicated Android Companion REST API (Device Registration, Auth, Status, Permissions, SMS Screening -> Incident Center)
app.use(
  '/api/android',
  createAndroidCompanionRouter({
    evaluateScamMessage: (input) => evaluateAndroidScamWithExistingEngine(input, false),
    reportConfirmedThreatIncident: appendIncidentFromTrustedSource,
  })
);

// Unified Mobile Integration REST API for Native Kotlin Android App (Message, Email, URL, Transaction, Alerts, Health)
app.use(
  '/api/mobile',
  createMobileApiRouter({
    evaluateScamMessage: (input) => evaluateAndroidScamWithExistingEngine(input, true),
    evaluateTransaction: evaluateMobileTransactionWithExistingEngine,
    reportConfirmedThreatIncident: appendIncidentFromTrustedSource,
    getHealthSnapshot: getAiHealthSnapshot,
  })
);

// Prevent unmatched /api/* routes from falling through to Vite/SPA HTML (HTTP 200)
app.use('/api', (req: Request, res: Response) => {
  return res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    code: 'API_ROUTE_NOT_FOUND',
  });
});

// Ensure Express body-parser / middleware errors under /api always return JSON (never HTML)
app.use('/api', (err: any, _req: Request, res: Response, _next: express.NextFunction) => {
  const rawStatus = Number(err?.status || err?.statusCode);
  const safeStatus =
    Number.isFinite(rawStatus) &&
    rawStatus >= 400 &&
    rawStatus < 600 &&
    rawStatus !== 403 &&
    rawStatus !== 502 &&
    rawStatus !== 503 &&
    rawStatus !== 504
      ? rawStatus
      : rawStatus === 403
        ? 401
        : 500;
  return res.status(safeStatus).json({
    error: err?.message || 'Unable to process API request payload.',
    code: err?.type === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE' : 'API_ERROR',
  });
});

// Vite Middleware for Development / Static serve in Production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);
  const disableHmr =
    process.env.DISABLE_HMR === 'true' || Boolean(process.env.NGINX_PORT);

  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (!isProd) {
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : { ignored: ['**/android/**', '**/data/**'] },
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api')) {
        return res.status(404).json({
          error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
          code: 'API_ROUTE_NOT_FOUND',
        });
      }
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const shutdown = () => {
    httpServer.close(() => {
      if (viteServer) {
        viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 1500).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[FinShield AI] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
