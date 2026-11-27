import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  classifyRiskScore,
  evaluateDeterministicUpiRisk,
  STRICT_UPI_VPA_REGEX,
} from './src/services/securePayRiskLogic';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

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

// Initialize GoogleGenAI client
const apiKey = process.env.GEMINI_API_KEY;
let aiClient: GoogleGenAI | null = null;

if (apiKey) {
  try {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  } catch (err) {
    console.error('Failed to initialize GoogleGenAI client:', err);
  }
}

function mapGeminiError(error: unknown): { status: number; message: string; code: string } {
  const errObj = error as { status?: number; message?: string };
  const rawMessage = errObj?.message || 'Unknown upstream AI error';

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    /api[_ ]?key[^a-z0-9]+(not valid|invalid|expired|missing)/i.test(rawMessage)
  ) {
    return {
      status: 400,
      message: 'The configured Gemini API key is invalid. Please check it in Settings > Secrets.',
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
  if (rawMessage.includes('PERMISSION_DENIED') || errObj?.status === 403) {
    return {
      status: 403,
      message: 'Permission denied by Gemini API. Please verify your API key in Settings > Secrets.',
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
      status: 502,
      message: 'The configured AI model endpoint was not found. Please try again later.',
      code: 'MODEL_NOT_FOUND',
    };
  }

  return {
    status: 502,
    message: 'AI scam analysis service could not process this request right now. Please retry.',
    code: 'AI_UPSTREAM_ERROR',
  };
}

// Health & status endpoint
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    aiAvailable: !!aiClient,
    model: GEMINI_MODEL,
    timestamp: new Date().toISOString(),
  });
});

// Endpoint: AI Scam Message Analysis
app.post('/api/gemini/analyze-scam', async (req: Request, res: Response) => {
  const { messageText, contextType } = req.body ?? {};

  if (!messageText || typeof messageText !== 'string' || !messageText.trim()) {
    return res.status(400).json({
      error: 'Please enter or paste a message to analyze.',
      code: 'INVALID_INPUT',
    });
  }

  const trimmedMessage = messageText.trim();
  if (trimmedMessage.length > 10000) {
    return res.status(400).json({
      error: 'Message exceeds the 10,000 character limit. Please shorten the text and retry.',
      code: 'INPUT_TOO_LONG',
    });
  }

  const channelLabel =
    typeof contextType === 'string' && contextType.trim()
      ? contextType.trim().slice(0, 80)
      : 'General Financial Message';

  if (!aiClient) {
    return res.status(503).json({
      error: 'Real-time AI analysis is unavailable because GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.',
      code: 'AI_KEY_MISSING',
    });
  }

  try {
    const systemInstruction = `You are FinShield AI, an expert financial fraud and social-engineering security analyst.
Your job is to evaluate user-submitted SMS messages, emails, WhatsApp/Telegram chats, and payment requests accurately and objectively.

Rules:
- Distinguish genuine bank alerts / benign messages from actual scams so legitimate messages are classified as Safe (0-29).
- Classify each message into one of three verdicts:
  - "Safe": riskScore 0-29 (riskCategory "Low")
  - "Suspicious": riskScore 30-69 (riskCategory "Medium")
  - "High Risk": riskScore 70-100 (riskCategory "High" for 70-84, "Critical" for 85-100)
- Check specifically for these 5 threat categories whenever present:
  1. "Suspicious Words" (deceptive terms, phishing vocabulary, credential/OTP/PIN/KYC bait, suspicious links)
  2. "Urgency Tactics" (artificial deadlines, suspension/disconnection threats, legal intimidation)
  3. "Fake Rewards" (lottery wins, cashback traps, guaranteed crypto/daily income promises)
  4. "Impersonation" (pretending to be a bank, HR recruiter, police/government officer, utility provider, courier, or acquaintance)
  5. "Payment Requests" (upfront fees, registration deposits, QR/UPI PIN collection traps, token payments, wire/gift-card demands)
- For every detected warning sign, quote the exact verbatim phrase from the message in "flaggedText" and explain in clear, beginner-friendly language why it indicates fraud.
- Extract verbatim suspicious words or short phrases into "suspiciousKeywords". If the message is Safe, return an empty array for "detectedIndicators" and "suspiciousKeywords", and provide helpful verification tips in "recommendedActions".
- Keep "summary" to 2-3 clear sentences.`;

    const callAnalyze = () =>
      aiClient!.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Channel context: ${channelLabel}\n\nSubmitted message:\n"""\n${trimmedMessage}\n"""`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              classification: {
                type: Type.STRING,
                enum: ['Safe', 'Suspicious', 'High Risk'],
                description: 'Overall verdict classification.',
              },
              riskCategory: {
                type: Type.STRING,
                enum: ['Low', 'Medium', 'High', 'Critical'],
                description: 'Granular risk severity level.',
              },
              riskScore: {
                type: Type.INTEGER,
                description: 'Risk score from 0 to 100.',
              },
              scamTypeDetected: {
                type: Type.STRING,
                description: 'Specific scam pattern name or "No Scam Detected" if safe.',
              },
              summary: {
                type: Type.STRING,
                description: 'Clear 2-3 sentence assessment of the message.',
              },
              suspiciousKeywords: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Exact suspicious words or short phrases from the message.',
              },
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
                    flaggedText: {
                      type: Type.STRING,
                      description: 'Exact verbatim snippet from the submitted message.',
                    },
                    explanation: {
                      type: Type.STRING,
                      description: 'Clear explanation of why this warning sign is dangerous.',
                    },
                    severity: {
                      type: Type.STRING,
                      enum: ['Low', 'Medium', 'High', 'Critical'],
                    },
                  },
                  required: ['category', 'flaggedText', 'explanation', 'severity'],
                },
              },
              recommendedActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Specific, practical safety steps the user should take.',
              },
              safeToEngage: {
                type: Type.BOOLEAN,
                description: 'Whether it is safe to trust or engage with this message.',
              },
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
      });

    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await callAnalyze();
        break;
      } catch (err: any) {
        const status = err?.status;
        const isNonRetryable = status === 400 || status === 401 || status === 403 || status === 404;
        if (attempt === 1 || isNonRetryable) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }

    const textOutput = response?.text?.trim();
    if (!textOutput) {
      return res.status(502).json({
        error: 'The AI model returned an empty response. Please retry your analysis.',
        code: 'EMPTY_AI_RESPONSE',
      });
    }

    const parsed = JSON.parse(textOutput);
    const numericScore = Number(parsed.riskScore);
    const riskScore = Number.isFinite(numericScore)
      ? Math.max(0, Math.min(100, Math.round(numericScore)))
      : 0;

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

    return res.json({
      classification,
      riskCategory,
      riskScore,
      scamTypeDetected:
        typeof parsed.scamTypeDetected === 'string' && parsed.scamTypeDetected.trim()
          ? parsed.scamTypeDetected.trim()
          : classification === 'Safe'
            ? 'Legitimate / Low-Risk Communication'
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
      modelName: GEMINI_MODEL,
    });
  } catch (error) {
    console.error('Error analyzing scam message with Gemini:', error);
    const mapped = mapGeminiError(error);
    return res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

// Endpoint: AI Financial Safety Copilot Chat
app.post('/api/gemini/copilot-chat', async (req: Request, res: Response) => {
  const { messages, incidentContext } = req.body;

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Messages array is required.' });
  }

  if (!aiClient) {
    return res.json({
      fallback: true,
      reply:
        "I am operating in offline knowledge mode. Golden rules for your financial safety: 1) Never enter your UPI PIN to receive money. 2) Banks never request OTP or passwords over SMS or phone calls. 3) If you suspect a compromised account, immediately freeze your card/account via your official bank mobile app.",
    });
  }

  try {
    const formattedHistory = messages.map((m: { role: string; content: string }) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const systemInstruction = `You are FinShield Copilot, a certified financial fraud prevention assistant.
Your goal is to guide users through suspected scams, explain deceptive tactics in clear beginner-friendly terms, and provide actionable cyber defense steps.
IMPORTANT COMPLIANCE RULES:
- Clearly state that you are an educational and advisory prototype, not a bank or law enforcement authority.
- Never ask users to provide sensitive details (PIN, OTP, CVV, passwords).
- If money was already sent, instruct them to call official cybercrime helplines (e.g., 1930 in India, IC3 in the US, or their local national fraud reporting agency) and contact their bank immediately.
- Be concise, reassuring, highly structured with bullet points.
${incidentContext ? `\nActive incident context in workspace:\n${JSON.stringify(incidentContext)}` : ''}`;

    const response = await aiClient.models.generateContent({
      model: GEMINI_MODEL,
      contents: formattedHistory,
      config: {
        systemInstruction,
      },
    });

    return res.json({
      reply: response.text || 'Unable to generate response.',
      aiPowered: true,
    });
  } catch (error: any) {
    console.error('Copilot chat error:', error);
    return res.status(500).json({
      error: 'Copilot conversation failed: ' + (error?.message || 'Unknown error'),
      fallback: true,
    });
  }
});

// Endpoint: Screenshot & OCR Analysis
app.post('/api/gemini/analyze-screenshot', async (req: Request, res: Response) => {
  const { imageBase64, mimeType } = req.body;

  if (!imageBase64) {
    return res.status(400).json({ error: 'Image base64 data is required.' });
  }

  if (!aiClient) {
    return res.json({
      fallback: true,
      extractedText:
        'OCR requires cloud connectivity. Please review or paste your screenshot text into the editor below.',
      riskCategory: 'Medium',
      riskScore: 50,
      detectedIndicators: [],
      recommendedActions: ['Review and verify sender contact directly.'],
    });
  }

  try {
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

    const response = await aiClient.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanBase64,
              mimeType: mimeType || 'image/png',
            },
          },
          {
            text: `Analyze this uploaded screenshot containing financial communications, SMS, chat, or transaction payment interface.
1. Extract ALL visible text with high fidelity (OCR).
2. Analyze if the text or interface depicts a scam, phishing, fake payment confirmation, or fraudulent demand.

Respond strictly with valid JSON conforming to this schema (no extra formatting):
{
  "extractedText": "The complete verbatim text found in the image",
  "riskCategory": "Low" | "Medium" | "High" | "Critical",
  "riskScore": number (0-100),
  "summary": "1-2 sentence assessment of visual or text indicators",
  "detectedIndicators": [
    {
      "category": "Visual Spoofing" | "Urgency" | "Impersonation" | "Credential Request" | "Fake Receipt",
      "flaggedText": "phrase from image",
      "explanation": "Why this element is flagged",
      "severity": "Low" | "Medium" | "High" | "Critical"
    }
  ],
  "recommendedActions": [
    "Recommended verification and defensive steps"
  ]
}`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
      },
    });

    const parsed = JSON.parse(response.text?.trim() || '{}');
    return res.json({ ...parsed, aiPowered: true });
  } catch (error: any) {
    console.error('Screenshot OCR error:', error);
    return res.status(500).json({
      error: 'Screenshot processing failed: ' + (error?.message || 'Unknown error'),
      fallback: true,
    });
  }
});

// Endpoint: Microphone Audio Transcription using gemini-3.5-transcribe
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

  // Reject all-zero payload buffers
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

  // WAV: "RIFF" .... "WAVE"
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

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    // WebM media clusters use Cluster ID 1F 43 B6 75; header-only recordings lack media frames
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

  // OGG: "OggS"
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return { detectedMime: 'audio/ogg' };
  }

  // FLAC: "fLaC"
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'fLaC') {
    return { detectedMime: 'audio/flac' };
  }

  // MP4 / M4A: .... "ftyp"
  if (buffer.length >= 8 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { detectedMime: 'audio/mp4' };
  }

  // MP3: "ID3" tag or MPEG audio frame sync (0xFF 0xE0 mask, excluding ADTS AAC)
  if (buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return { detectedMime: 'audio/mp3' };
  }
  if (
    buffer.length >= 2 &&
    buffer[0] === 0xff &&
    (buffer[1] & 0xf6) === 0xf0
  ) {
    return { detectedMime: 'audio/aac' };
  }
  if (
    buffer.length >= 2 &&
    buffer[0] === 0xff &&
    (buffer[1] & 0xe0) === 0xe0
  ) {
    return { detectedMime: 'audio/mp3' };
  }

  return { detectedMime: null };
}

app.post('/api/gemini/transcribe-audio', async (req: Request, res: Response) => {
  const { audioBase64, mimeType } = req.body ?? {};

  if (!audioBase64 || typeof audioBase64 !== 'string' || !audioBase64.trim()) {
    return res.status(400).json({
      error: 'Audio recording data is required for transcription.',
      code: 'INVALID_AUDIO_INPUT',
    });
  }

  // Strip any RFC 2397 data URL prefix (e.g. data:audio/webm;codecs=opus;base64, or data:application/octet-stream;base64,)
  const cleanBase64 = audioBase64
    .trim()
    .replace(/^data:[^,]*;base64,/i, '')
    .replace(/\s+/g, '');

  if (!cleanBase64 || cleanBase64.length > 14 * 1024 * 1024) {
    return res.status(400).json({
      error: 'Audio recording is empty or exceeds the maximum supported size.',
      code: 'AUDIO_SIZE_INVALID',
    });
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return res.status(400).json({
      error: 'Audio payload encoding is invalid or corrupted. Please record or upload the audio again.',
      code: 'INVALID_AUDIO_ENCODING',
    });
  }

  const audioBuffer = Buffer.from(cleanBase64, 'base64');
  const containerCheck = detectAudioContainer(audioBuffer);
  if (containerCheck.emptyOrCorruptedReason) {
    return res.status(400).json({
      error: containerCheck.emptyOrCorruptedReason,
      code: 'INVALID_AUDIO_DATA',
    });
  }

  const rawMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  const aliasedMime = AUDIO_MIME_ALIASES[rawMime];
  const normalizedMimeType = containerCheck.detectedMime || aliasedMime;

  if (!normalizedMimeType) {
    return res.status(400).json({
      error:
        'Unsupported or unrecognized audio format. Please record via microphone or upload WAV, MP3, M4A, WebM, OGG, AAC, or FLAC audio.',
      code: 'UNSUPPORTED_AUDIO_FORMAT',
    });
  }

  if (!aiClient) {
    return res.status(503).json({
      error: 'Audio transcription is unavailable because GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.',
      code: 'AI_KEY_MISSING',
    });
  }

  try {
    const response = await aiClient.models.generateContent({
      model: TRANSCRIBE_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: normalizedMimeType,
              data: cleanBase64,
            },
          },
          {
            text: 'Transcribe the spoken audio accurately into plain text. Return only the verbatim transcript without extra commentary.',
          },
        ],
      },
    });

    const transcript = response.text?.trim() || '';
    if (!transcript) {
      return res.status(422).json({
        error: 'No clear speech was detected in the recording. Please speak closer to your microphone and try again.',
        code: 'EMPTY_TRANSCRIPT',
      });
    }

    return res.json({
      transcript,
      aiPowered: true,
      modelName: TRANSCRIBE_MODEL,
    });
  } catch (error) {
    console.error('Error transcribing audio with Gemini:', error);
    const mapped = mapGeminiError(error);
    return res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

// FinShield Secure Pay: Server-side UPI Risk Database & AI Payment Protection
app.post('/api/gemini/analyze-upi-payment', async (req: Request, res: Response) => {
  const {
    upiId,
    recipientName,
    amount,
    transactionNote,
    qrMode,
    qrSource,
    localDatabaseMatch,
  } = req.body ?? {};

  const deterministic = evaluateDeterministicUpiRisk({
    upiId: typeof upiId === 'string' ? upiId : '',
    recipientName: typeof recipientName === 'string' ? recipientName.slice(0, 100) : undefined,
    amount: Number(amount),
    transactionNote: typeof transactionNote === 'string' ? transactionNote.slice(0, 140) : undefined,
    qrMode: typeof qrMode === 'string' ? qrMode.slice(0, 20) : undefined,
    qrSource: typeof qrSource === 'string' ? qrSource.slice(0, 20) : 'manual',
    reportedDbMatch:
      localDatabaseMatch && typeof localDatabaseMatch === 'object'
        ? localDatabaseMatch
        : null,
  });

  if (!deterministic.valid) {
    return res.status(400).json({
      error: deterministic.validationError || 'Invalid UPI payment input.',
      code:
        deterministic.pspHandle === '' && !STRICT_UPI_VPA_REGEX.test(String(upiId || '').trim())
          ? 'INVALID_UPI_ID'
          : 'INVALID_PAYMENT_INPUT',
    });
  }

  if (!aiClient) {
    return res.status(503).json({
      error: 'AI payment risk analysis is unavailable because GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.',
      code: 'AI_KEY_MISSING',
    });
  }

  const cleanUpiId = deterministic.cleanUpiId;
  const cleanRecipientName =
    typeof recipientName === 'string' ? recipientName.trim().slice(0, 100) : '';
  const cleanNote =
    typeof transactionNote === 'string' ? transactionNote.trim().slice(0, 140) : '';
  const cleanMode = typeof qrMode === 'string' ? qrMode.trim().slice(0, 20) : '';
  const numericAmount = Number(amount);

  try {
    const systemInstruction = `You are FinShield Secure Pay AI, a cautious financial payment risk analyst for Indian UPI payments.
Your job is to inspect the deterministic findings and payment context, then provide:
1. A concise 2-3 sentence summary explaining WHY the risk score applies, strictly separating verified syntax/database facts from unverified recipient identity.
2. Any additional contextual AI risk points (0 to 25) ONLY if there are contextual scam cues beyond the deterministic findings.
3. Concise warnings and actionable safety recommendations.

STRICT TRUTHFULNESS RULES:
- NEVER describe an unverified UPI ID as "verified", "bank-verified", "NPCI-verified", or "guaranteed safe".
- NEVER treat zero prior fraud reports as proof that a UPI ID is safe.
- NEVER invent bank account ownership, NPCI directory verification, or past transaction history.`;

    const response = await aiClient.models.generateContent({
      model: GEMINI_MODEL,
      contents: JSON.stringify({
        upiId: cleanUpiId,
        pspHandle: deterministic.pspHandle,
        inStaticNpciHandleList: deterministic.knownNpciHandleListMatch,
        recipientName: cleanRecipientName || '(Not provided)',
        amountInr: numericAmount,
        transactionNote: cleanNote || '(None)',
        qrMode: cleanMode || '(None)',
        inputSource: qrSource || 'manual',
        fraudDatabaseMatch: deterministic.databaseMatch,
        deterministicScore: deterministic.deterministicScore,
        deterministicBreakdown: deterministic.scoreBreakdown,
      }),
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            additionalContextualRiskPoints: {
              type: Type.INTEGER,
              description: 'Additional contextual risk points from 0 to 25 if extra scam cues exist beyond deterministic checks; otherwise 0.',
            },
            additionalRiskReason: {
              type: Type.STRING,
              description: 'Exact reason for any additional contextual risk points, or brief note if 0.',
            },
            summary: {
              type: Type.STRING,
              description: 'Clear 2-3 sentence summary explaining why the score was assigned while stating that recipient identity is unverified if not bank-verified.',
            },
            aiWarnings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  title: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  severity: {
                    type: Type.STRING,
                    enum: ['Low', 'Medium', 'High', 'Critical'],
                  },
                },
                required: ['category', 'title', 'explanation', 'severity'],
              },
            },
            recommendedActions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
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
    });

    const textOutput = response.text?.trim();
    if (!textOutput) {
      return res.status(502).json({
        error: 'The AI payment risk analyzer returned an empty response. Please retry.',
        code: 'EMPTY_AI_RESPONSE',
      });
    }

    const parsed = JSON.parse(textOutput);
    const rawAiDelta = Number(parsed.additionalContextualRiskPoints);
    const maxPossibleAddition = Math.max(0, 100 - deterministic.deterministicScore);
    const aiDelta = Number.isFinite(rawAiDelta)
      ? Math.max(0, Math.min(25, maxPossibleAddition, Math.round(rawAiDelta)))
      : 0;

    const scoreBreakdown = [...deterministic.scoreBreakdown];
    if (aiDelta > 0) {
      scoreBreakdown.push({
        factor: 'AI Contextual Risk Assessment',
        points: aiDelta,
        reason:
          typeof parsed.additionalRiskReason === 'string' && parsed.additionalRiskReason.trim()
            ? parsed.additionalRiskReason.trim()
            : 'Additional contextual fraud pattern risk identified by Gemini AI.',
        source: 'AI Risk Estimate',
      });
    }

    const finalScore = Math.max(
      0,
      Math.min(100, deterministic.deterministicScore + aiDelta)
    );
    const { verdict, riskCategory } = classifyRiskScore(finalScore);
    const paymentBlocked = deterministic.paymentBlocked || verdict === 'High Risk';

    const aiWarnings = Array.isArray(parsed.aiWarnings)
      ? parsed.aiWarnings.map((w: any) => ({
          category: String(w.category || 'AI Pattern Assessment'),
          title: String(w.title || 'AI Payment Risk Note'),
          explanation: String(w.explanation || ''),
          severity:
            w.severity === 'Critical' || w.severity === 'High' || w.severity === 'Medium'
              ? w.severity
              : 'Low',
          evidenceSource: 'AI Risk Estimate' as const,
        }))
      : [];

    const combinedWarnings = [...deterministic.warnings, ...aiWarnings];

    return res.json({
      upiId: cleanUpiId,
      recipientName: cleanRecipientName || undefined,
      amount: numericAmount,
      transactionNote: cleanNote || undefined,
      riskScore: finalScore,
      riskCategory,
      verdict,
      paymentBlocked,
      databaseMatch: deterministic.databaseMatch,
      verifiedFacts: deterministic.verifiedInformation,
      verifiedInformation: deterministic.verifiedInformation,
      unverifiedInformation: deterministic.unverifiedInformation,
      scoreBreakdown,
      warnings: combinedWarnings,
      aiSummary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : `Assigned risk score ${finalScore}/100 based on ${scoreBreakdown.length} deterministic and AI factors. Recipient identity remains unverified.`,
      recommendedActions: Array.isArray(parsed.recommendedActions)
        ? parsed.recommendedActions.filter((a: unknown) => typeof a === 'string' && a.trim().length > 0)
        : [
            'Verify the bank-registered recipient name inside your official UPI app before confirming.',
            'Never enter your UPI PIN if someone claims you are receiving money or a refund.',
          ],
      aiPowered: true,
      modelName: GEMINI_MODEL,
      unreportedDisclaimer: deterministic.databaseMatch.matched
        ? 'Matched FinShield reported fraud database. Payment initiation is blocked inside FinShield.'
        : 'Unverified Recipient Notice: Zero prior reports do NOT prove safety. FinShield does not have live bank or NPCI account-holder verification.',
      analyzedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error analyzing UPI payment with Gemini:', error);
    const mapped = mapGeminiError(error);
    return res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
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
// Cashfree Payment Gateway (TEST / Sandbox) Integration + Persistent Server DB
// =============================================================================
const CASHFREE_SANDBOX_BASE = 'https://sandbox.cashfree.com/pg';
const CASHFREE_API_VERSION = '2025-01-01';
const CASHFREE_DB_DIR = path.resolve(__dirname, 'data');
const CASHFREE_DB_FILE = path.join(CASHFREE_DB_DIR, 'cashfree-transactions.json');

type CashfreeMappedStatus = 'Successful' | 'Failed' | 'Pending';

interface CashfreeStoredOrder {
  orderId: string;
  cfOrderId?: string;
  amount: number;
  currency: 'INR';
  upiId: string;
  recipientName?: string;
  transactionNote?: string;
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

function getCashfreeCredentials(): { appId: string; secretKey: string } | null {
  const appId = process.env.CASHFREE_APP_ID?.trim() || '';
  const secretKey = process.env.CASHFREE_SECRET_KEY?.trim() || '';
  if (!appId || !secretKey) return null;
  return { appId, secretKey };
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
  payments: any[]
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
        rawMsg || 'Payment confirmed as PAID directly by Cashfree Sandbox backend verification.',
    };
  }

  if (
    orderStatus === 'EXPIRED' ||
    orderStatus === 'TERMINATED' ||
    orderStatus === 'CANCELLED' ||
    paymentStatus === 'FAILED' ||
    paymentStatus === 'CANCELLED' ||
    paymentStatus === 'USER_DROPPED' ||
    paymentStatus === 'VOID'
  ) {
    return {
      status: 'Failed',
      cashfreeOrderStatus: orderStatus,
      cfPaymentId,
      paymentMethod: paymentGroup,
      paymentMessage:
        rawMsg ||
        `Cashfree reported order/payment status "${paymentStatus || orderStatus}". No funds were captured.`,
    };
  }

  return {
    status: 'Pending',
    cashfreeOrderStatus: orderStatus,
    cfPaymentId,
    paymentMethod: paymentGroup,
    paymentMessage:
      rawMsg ||
      `Cashfree order status is "${orderStatus}"${paymentStatus ? ` (payment: ${paymentStatus})` : ''}. Awaiting final gateway confirmation.`,
  };
}

// Public non-sensitive Cashfree environment status
app.get('/api/cashfree/config', (_req: Request, res: Response) => {
  const creds = getCashfreeCredentials();
  return res.json({
    configured: Boolean(creds),
    environment: 'sandbox',
  });
});

// Server-verified Cashfree transactions from persistent DB (only returns verified transactions)
app.get('/api/cashfree/transactions', (_req: Request, res: Response) => {
  const verifiedRecords = Array.from(cashfreeOrdersStore.values())
    .filter((entry) => entry.serverVerified || entry.webhookVerified)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 30);

  return res.json({
    transactions: verifiedRecords,
    environment: 'sandbox',
  });
});

// Create Cashfree Payment Order (Sandbox / TEST environment)
app.post('/api/cashfree/create-order', async (req: Request, res: Response) => {
  const body = req.body ?? {};

  const sensitiveField = findProhibitedSensitiveField(body);
  if (sensitiveField) {
    return res.status(400).json({
      error:
        'Security Policy Violation: FinShield never accepts, collects, or stores UPI PINs, passwords, or card details.',
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const {
    upiId,
    recipientName,
    amount,
    transactionNote,
    verdict,
    confirmedByUser,
    suspiciousReviewConfirmed,
    customerName,
    customerPhone,
    customerEmail,
    localDatabaseMatch,
  } = body;

  const deterministicCheck = evaluateDeterministicUpiRisk({
    upiId: typeof upiId === 'string' ? upiId : '',
    recipientName: typeof recipientName === 'string' ? recipientName.slice(0, 100) : undefined,
    amount: Number(amount),
    transactionNote: typeof transactionNote === 'string' ? transactionNote.slice(0, 140) : undefined,
    reportedDbMatch:
      localDatabaseMatch && typeof localDatabaseMatch === 'object' ? localDatabaseMatch : null,
  });

  if (!deterministicCheck.valid) {
    return res.status(400).json({
      error: deterministicCheck.validationError || 'Valid recipient UPI ID and INR amount are required.',
      code: 'INVALID_PAYMENT_INPUT',
    });
  }

  if (verdict === 'High Risk' || deterministicCheck.paymentBlocked) {
    return res.status(403).json({
      error:
        'Blocked by FinShield Secure Pay: High-Risk or reported fraudulent UPI IDs cannot initiate Cashfree orders.',
      code: 'HIGH_RISK_BLOCKED',
    });
  }

  if (confirmedByUser !== true) {
    return res.status(400).json({
      error: 'Explicit user confirmation is required before creating a Cashfree payment order.',
      code: 'CONFIRMATION_REQUIRED',
    });
  }

  if (verdict === 'Suspicious' && suspiciousReviewConfirmed !== true) {
    return res.status(400).json({
      error: 'Suspicious recipient review acknowledgments must be completed first.',
      code: 'SUSPICIOUS_REVIEW_REQUIRED',
    });
  }

  const normalizedPhone = normalizeIndianPhone(customerPhone);
  if (!normalizedPhone) {
    return res.status(400).json({
      error: 'Enter a valid 10-digit Indian mobile number (starting with 6-9) for Cashfree checkout.',
      code: 'INVALID_CUSTOMER_PHONE',
    });
  }

  const cleanEmail =
    typeof customerEmail === 'string' && customerEmail.trim()
      ? customerEmail.trim().slice(0, 100)
      : undefined;
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({
      error: 'Enter a valid customer email address or leave the email field blank.',
      code: 'INVALID_CUSTOMER_EMAIL',
    });
  }

  const creds = getCashfreeCredentials();
  if (!creds) {
    return res.status(503).json({
      error:
        'Cashfree Sandbox credentials (CASHFREE_APP_ID and CASHFREE_SECRET_KEY) are not configured on the server. Add them in Settings > Secrets to open Cashfree Test Checkout.',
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
    const cfRes = await fetch(`${CASHFREE_SANDBOX_BASE}/orders`, {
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
      return res.status(cfRes.status >= 400 && cfRes.status < 500 ? cfRes.status : 502).json({
        error: isAuthFailure
          ? 'Cashfree Sandbox authentication failed. Ensure CASHFREE_APP_ID and CASHFREE_SECRET_KEY in Settings > Secrets are valid Cashfree TEST/Sandbox credentials.'
          : cfData?.message ||
            'Cashfree Sandbox rejected the order creation request. Verify your Cashfree TEST credentials in Settings > Secrets.',
        code: cfData?.code || 'CASHFREE_ORDER_ERROR',
      });
    }

    const nowIso = new Date().toISOString();
    const storedRecord: CashfreeStoredOrder = {
      orderId: String(cfData.order_id || orderId),
      cfOrderId: cfData.cf_order_id ? String(cfData.cf_order_id) : undefined,
      amount: numericAmount,
      currency: 'INR',
      upiId: deterministicCheck.cleanUpiId,
      recipientName:
        typeof recipientName === 'string' && recipientName.trim()
          ? recipientName.trim().slice(0, 100)
          : undefined,
      transactionNote:
        typeof transactionNote === 'string' && transactionNote.trim()
          ? transactionNote.trim().slice(0, 140)
          : undefined,
      status: 'Pending',
      cashfreeOrderStatus: String(cfData.order_status || 'ACTIVE'),
      paymentMessage: 'Cashfree order created. Awaiting payment completion and server-side verification.',
      serverVerified: false,
      webhookVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    cashfreeOrdersStore.set(storedRecord.orderId, storedRecord);
    persistCashfreeDb();

    return res.json({
      orderId: storedRecord.orderId,
      cfOrderId: storedRecord.cfOrderId || '',
      paymentSessionId: String(cfData.payment_session_id),
      orderStatus: storedRecord.cashfreeOrderStatus,
      amount: numericAmount,
      currency: 'INR',
      environment: 'sandbox',
    });
  } catch (err: any) {
    console.error('Cashfree create order network error:', err);
    return res.status(502).json({
      error: 'Unable to reach Cashfree Sandbox API right now. Please retry in a moment.',
      code: 'CASHFREE_NETWORK_ERROR',
    });
  }
});

// Verify payment status directly with Cashfree Sandbox backend API
app.get('/api/cashfree/verify-order/:orderId', async (req: Request, res: Response) => {
  const orderId = String(req.params.orderId || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) {
    return res.status(400).json({
      error: 'Invalid Cashfree order ID format.',
      code: 'INVALID_ORDER_ID',
    });
  }

  const creds = getCashfreeCredentials();
  if (!creds) {
    return res.status(503).json({
      error:
        'Cashfree Sandbox credentials (CASHFREE_APP_ID and CASHFREE_SECRET_KEY) are not configured on the server.',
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
      fetch(`${CASHFREE_SANDBOX_BASE}/orders/${encodeURIComponent(orderId)}`, {
        method: 'GET',
        headers,
      }),
      fetch(`${CASHFREE_SANDBOX_BASE}/orders/${encodeURIComponent(orderId)}/payments`, {
        method: 'GET',
        headers,
      }),
    ]);

    const orderData: any = await orderRes.json().catch(() => ({}));
    if (!orderRes.ok) {
      return res.status(orderRes.status === 404 ? 404 : 502).json({
        error:
          orderData?.message ||
          `Unable to verify Cashfree order "${orderId}" directly with Cashfree.`,
        code: orderData?.code || 'CASHFREE_VERIFY_ERROR',
      });
    }

    const paymentsJson: any = paymentsRes.ok ? await paymentsRes.json().catch(() => []) : [];
    const paymentsList = Array.isArray(paymentsJson) ? paymentsJson : [];

    const mapped = mapCashfreeOrderAndPaymentsStatus(orderData.order_status, paymentsList);
    const existing = cashfreeOrdersStore.get(orderId);

    // Preserve verified webhook terminal status if Cashfree API has not yet propagated it
    const finalStatus: CashfreeMappedStatus =
      mapped.status === 'Successful' ||
      (existing?.webhookVerified && existing.status === 'Successful')
        ? 'Successful'
        : mapped.status === 'Failed' ||
            (existing?.webhookVerified && existing.status === 'Failed')
          ? 'Failed'
          : 'Pending';

    const nowIso = new Date().toISOString();
    const updatedRecord: CashfreeStoredOrder = {
      orderId: String(orderData.order_id || orderId),
      cfOrderId: orderData.cf_order_id ? String(orderData.cf_order_id) : existing?.cfOrderId,
      amount: Number(orderData.order_amount ?? existing?.amount ?? 0),
      currency: 'INR',
      upiId: existing?.upiId || 'cashfree-checkout@upi',
      recipientName: existing?.recipientName,
      transactionNote: existing?.transactionNote,
      status: finalStatus,
      cashfreeOrderStatus: mapped.cashfreeOrderStatus,
      cfPaymentId: mapped.cfPaymentId || existing?.cfPaymentId,
      paymentMethod: mapped.paymentMethod || existing?.paymentMethod,
      paymentMessage: mapped.paymentMessage,
      serverVerified: true,
      webhookVerified: Boolean(existing?.webhookVerified),
      webhookEventType: existing?.webhookEventType,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    cashfreeOrdersStore.set(orderId, updatedRecord);
    persistCashfreeDb();

    return res.json({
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
      environment: 'sandbox',
    });
  } catch (err: any) {
    console.error('Cashfree verify order network error:', err);
    return res.status(502).json({
      error: 'Network error while verifying order status with Cashfree Sandbox.',
      code: 'CASHFREE_NETWORK_ERROR',
    });
  }
});

// Cashfree Webhook Receiver with HMAC-SHA256 Signature Verification
app.post('/api/cashfree/webhook', (req: Request, res: Response) => {
  const creds = getCashfreeCredentials();
  if (!creds) {
    return res.status(503).json({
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
    .createHmac('sha256', creds.secretKey)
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
    let mappedStatus: CashfreeMappedStatus = 'Pending';

    if (eventType === 'PAYMENT_SUCCESS_WEBHOOK' || paymentStatus === 'SUCCESS') {
      mappedStatus = 'Successful';
    } else if (
      eventType === 'PAYMENT_FAILED_WEBHOOK' ||
      eventType === 'PAYMENT_USER_DROPPED_WEBHOOK' ||
      paymentStatus === 'FAILED' ||
      paymentStatus === 'USER_DROPPED' ||
      paymentStatus === 'CANCELLED'
    ) {
      mappedStatus = 'Failed';
    }

    const existing = cashfreeOrdersStore.get(orderId);
    const nowIso = new Date().toISOString();
    cashfreeOrdersStore.set(orderId, {
      orderId,
      cfOrderId: existing?.cfOrderId,
      amount: Number(orderInfo?.order_amount ?? paymentInfo?.payment_amount ?? existing?.amount ?? 0),
      currency: 'INR',
      upiId: existing?.upiId || 'cashfree-checkout@upi',
      recipientName: existing?.recipientName,
      transactionNote: existing?.transactionNote,
      status: mappedStatus,
      cashfreeOrderStatus:
        mappedStatus === 'Successful'
          ? 'PAID'
          : mappedStatus === 'Failed'
            ? paymentStatus || 'FAILED'
            : existing?.cashfreeOrderStatus || 'ACTIVE',
      cfPaymentId: paymentInfo?.cf_payment_id
        ? String(paymentInfo.cf_payment_id)
        : existing?.cfPaymentId,
      paymentMethod: paymentInfo?.payment_group
        ? String(paymentInfo.payment_group).toUpperCase()
        : existing?.paymentMethod,
      paymentMessage:
        typeof paymentInfo?.payment_message === 'string' && paymentInfo.payment_message.trim()
          ? paymentInfo.payment_message.trim()
          : `Verified Cashfree webhook (${eventType || paymentStatus}).`,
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

// Vite Middleware for Development / Static serve in Production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[FinShield AI] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
