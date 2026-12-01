import React, { useState, useRef, useEffect } from 'react';
import {
  BotMessageSquare,
  Send,
  Sparkles,
  User,
  RefreshCw,
  Lightbulb,
  AlertCircle,
  Info,
  Mic,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { sendCopilotMessage } from '../../services/api';
import { AiStatusInfo, CopilotMessage } from '../../types';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';
import { AudioTranscribeButton, VoiceStatusState } from '../common/AudioTranscribeButton';
import { useLanguage } from '../../i18n/LanguageContext';
import { getLanguageMeta } from '../../i18n/types';
import { formatTimeOnlyIST } from '../../utils/dateTime';

interface SafetyCopilotModuleProps {
  initialPrompt?: string;
  aiStatus?: AiStatusInfo;
}

export const SafetyCopilotModule: React.FC<SafetyCopilotModuleProps> = ({
  initialPrompt,
  aiStatus,
}) => {
  const { language, t } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const dateLocale = getLanguageMeta(language).dateLocale;

  const welcomeMessage: CopilotMessage = {
    id: 'msg-1',
    role: 'assistant',
    content: t('copilot.welcome'),
    timestamp: formatTimeOnlyIST(new Date(), dateLocale),
    aiPowered: false,
    analysisMode: 'rule-based',
    modelName: L('Rule-Based Safety Engine', 'ನಿಯಮ-ಆಧಾರಿತ ಸುರಕ್ಷತಾ ಎಂಜಿನ್', 'नियम-आधारित सुरक्षा इंजन'),
  };

  const suggestedQuestions = [
    t('copilot.prompt1'),
    t('copilot.prompt2'),
    t('copilot.prompt3'),
    t('copilot.prompt4'),
    L(
      'How can I tell if an online shopping or bank website is fake?',
      'ಆನ್‌ಲೈನ್ ಶಾಪಿಂಗ್ ಅಥವಾ ಬ್ಯಾಂಕ್ ವೆಬ್‌ಸೈಟ್ ನಕಲಿಯೇ ಎಂದು ನಾನು ಹೇಗೆ ತಿಳಿಯುವುದು?',
      'मैं कैसे पहचानूं कि कोई ऑनलाइन शॉपिंग या बैंक वेबसाइट नकली है?'
    ),
  ];

  const [messages, setMessages] = useState<CopilotMessage[]>(() => {
    if (initialPrompt) {
      return [
        welcomeMessage,
        {
          id: 'init-user',
          role: 'user',
          content: initialPrompt,
          timestamp: formatTimeOnlyIST(new Date(), dateLocale),
        },
      ];
    }
    return [welcomeMessage];
  });

  const [input, setInput] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatusState>({ phase: 'idle' });
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  useEffect(() => {
    if (initialPrompt && messages.length === 2 && messages[1].id === 'init-user') {
      void handleInitialQuery(messages[1].content);
    }
  }, [initialPrompt]);

  const sendHistoryToCopilot = async (conversation: CopilotMessage[]) => {
    setApiError(null);
    setLoading(true);
    try {
      const apiPayload = conversation
        .filter((m) => m.id !== 'msg-1' && (m.role === 'user' || m.role === 'assistant'))
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendCopilotMessage(apiPayload);
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          timestamp: formatTimeOnlyIST(new Date(), dateLocale),
          aiPowered: res.aiPowered,
          analysisMode: res.analysisMode,
          modelName: res.modelName,
          fallbackReason: res.fallbackReason,
        },
      ]);
    } catch (err: any) {
      console.error('Copilot send error:', err);
      setApiError(
        err?.message ||
          'Safety Copilot could not reach the FinShield backend. Check connectivity or retry.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleInitialQuery = async (queryText: string) => {
    await sendHistoryToCopilot([
      {
        id: 'init-user',
        role: 'user',
        content: queryText,
        timestamp: formatTimeOnlyIST(new Date(), dateLocale),
      },
    ]);
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userText = input.trim();
    setInput('');
    setVoiceError(null);

    const newMessages: CopilotMessage[] = [
      ...messages,
      {
        id: `user-${Date.now()}`,
        role: 'user',
        content: userText,
        timestamp: formatTimeOnlyIST(new Date(), dateLocale),
      },
    ];

    setMessages(newMessages);
    await sendHistoryToCopilot(newMessages);
  };

  const handleRetryLast = async () => {
    if (loading) return;
    await sendHistoryToCopilot(messages);
  };

  const handleResetChat = () => {
    if (loading) return;
    setMessages([welcomeMessage]);
    setApiError(null);
    setVoiceError(null);
  };

  const handleSelectSuggested = (q: string) => {
    setInput(q);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <BotMessageSquare className="h-6 w-6 sm:h-7 sm:w-7 text-purple-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>{t('copilot.title')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {t('copilot.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            title={aiStatus?.reason || undefined}
            className={`text-xs sm:text-sm font-mono px-3.5 py-1.5 rounded-xl font-semibold shadow-sm flex items-center gap-2 border ${
              aiStatus?.aiAvailable
                ? 'text-purple-200 bg-purple-950/60 border-purple-500/40'
                : 'text-cyan-200 bg-cyan-950/50 border-cyan-500/40'
            }`}
          >
            {aiStatus?.aiAvailable ? (
              <Sparkles className="h-4 w-4 text-purple-400" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-cyan-400" />
            )}
            {aiStatus?.aiAvailable ? aiStatus.model : t('common.ruleBased')}
          </span>

          <button
            type="button"
            onClick={handleResetChat}
            disabled={loading}
            className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            title={L('New Chat', 'ಹೊಸ ಚಾಟ್', 'नई चैट')}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{L('New Chat', 'ಹೊಸ ಚಾಟ್', 'नई चैट')}</span>
          </button>
        </div>
      </div>

      {/* Clear notice when external LLM AI is unavailable */}
      {aiStatus && !aiStatus.aiAvailable && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-3 text-xs sm:text-sm text-amber-100 flex items-start gap-3"
        >
          <Info className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold text-amber-200">
              {L(
                'Rule-Based Safety Engine Active',
                'ನಿಯಮ-ಆಧಾರಿತ ಸುರಕ್ಷತಾ ಎಂಜಿನ್ ಸಕ್ರಿಯವಾಗಿದೆ',
                'नियम-आधारित सुरक्षा इंजन सक्रिय है'
              )}
            </div>
            <p className="text-xs text-amber-200/80 leading-relaxed">
              {L(
                'Structured local fraud response guidance is active right now.',
                'ಸ್ಥಳೀಯ ವಂಚನೆ ರಕ್ಷಣಾ ಮಾರ್ಗದರ್ಶನ ಈಗ ಸಕ್ರಿಯವಾಗಿದೆ.',
                'स्थानीय धोखाधड़ी सुरक्षा मार्गदर्शन अभी सक्रिय है।'
              )}
            </p>
          </div>
        </div>
      )}

      {/* Suggested Questions */}
      <div>
        <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3 flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-cyan-400" />
          <span>{t('copilot.quickPrompts')}</span>
        </label>
        <div className="flex flex-wrap gap-2.5">
          {suggestedQuestions.map((q, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectSuggested(q)}
              className="w-full sm:w-auto min-h-[44px] rounded-xl border border-slate-800 bg-[#0c1427]/90 px-3.5 py-2 text-xs sm:text-sm text-slate-200 hover:border-purple-500/50 hover:bg-[#141538] hover:text-white transition-all text-left cursor-pointer font-medium [overflow-wrap:anywhere]"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Workspace */}
      <HolographicPanel
        title={t('copilot.title')}
        subtitle={t('copilot.subtitle')}
        icon={<BotMessageSquare className="h-5 w-5 text-purple-400" />}
        glow="purple"
      >
        <div className="space-y-6">
          {/* Messages Stream */}
          <div className="min-h-[220px] sm:min-h-[380px] max-h-[52dvh] sm:max-h-[520px] [@media(max-height:520px)]:min-h-[160px] [@media(max-height:520px)]:max-h-[38dvh] overflow-y-auto space-y-4 pr-1 sm:pr-2 scrollbar-none">
            {messages.map((m) => {
              const isAssistant = m.role === 'assistant';
              const isRuleBased = isAssistant && !m.aiPowered;
              const displayContent = m.id === 'msg-1' ? t('copilot.welcome') : m.content;
              const displayTimestamp = m.id === 'msg-1' ? t('common.justNow') : m.timestamp;
              return (
                <div
                  key={m.id}
                  className={`flex items-start gap-2.5 sm:gap-3.5 ${isAssistant ? '' : 'flex-row-reverse'}`}
                >
                  <div
                    className={`flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl text-white font-bold shadow-md ${
                      isAssistant
                        ? 'bg-gradient-to-tr from-purple-600 to-indigo-600 border border-purple-400/40'
                        : 'bg-cyan-600 border border-cyan-400/40'
                    }`}
                  >
                    {isAssistant ? <BotMessageSquare className="h-4 w-4 sm:h-5 sm:w-5" /> : <User className="h-4 w-4 sm:h-5 sm:w-5" />}
                  </div>

                  <div
                    className={`max-w-[85%] sm:max-w-[82%] min-w-0 [overflow-wrap:anywhere] rounded-2xl p-3.5 sm:p-5 text-sm sm:text-base leading-relaxed ${
                      isAssistant
                        ? 'bg-slate-900/90 text-slate-100 border border-slate-800'
                        : 'bg-gradient-to-r from-cyan-950 to-blue-950 text-cyan-100 border border-cyan-500/40'
                    }`}
                  >
                    <div className="whitespace-pre-wrap font-sans [overflow-wrap:anywhere]">{displayContent}</div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono">
                      <span>{displayTimestamp}</span>
                      {isAssistant && (
                        <span
                          title={m.fallbackReason || undefined}
                          className={`inline-flex max-w-full min-w-0 whitespace-normal break-words items-center gap-1.5 rounded-md px-2 py-0.5 font-semibold border ${
                            m.aiPowered
                              ? 'text-purple-200 bg-purple-950/60 border-purple-500/40'
                              : 'text-cyan-200 bg-cyan-950/50 border-cyan-500/35'
                          }`}
                        >
                          {m.aiPowered ? (
                            <Sparkles className="h-3 w-3 shrink-0 text-purple-400" />
                          ) : (
                            <ShieldCheck className="h-3 w-3 shrink-0 text-cyan-400" />
                          )}
                          <span>
                            {isRuleBased
                              ? `${t('common.ruleBased')} · FinShield`
                              : m.modelName || t('common.aiPowered')}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-600/40 text-purple-300 border border-purple-500/30">
                  <RefreshCw className="h-5 w-5 animate-spin text-purple-400" />
                </div>
                <div className="rounded-2xl bg-slate-900/90 p-4 border border-slate-800 text-sm text-slate-300">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-purple-400 animate-pulse" />
                    <span>{t('copilot.thinking')}</span>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {apiError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{apiError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleRetryLast()}
                  disabled={loading}
                  className="rounded-lg border border-rose-400/50 bg-rose-900/40 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800/60 cursor-pointer"
                >
                  {t('common.retry')}
                </button>
                <button
                  type="button"
                  onClick={() => setApiError(null)}
                  className="text-xs text-rose-300 hover:text-white cursor-pointer"
                >
                  {t('common.close')}
                </button>
              </div>
            </div>
          )}

          {/* Voice listening / processing status */}
          {(voiceStatus.phase === 'requesting' ||
            voiceStatus.phase === 'listening' ||
            voiceStatus.phase === 'processing') && (
            <div
              role="status"
              className="rounded-xl border border-purple-500/40 bg-purple-950/30 px-4 py-2.5 text-xs sm:text-sm text-purple-100 flex flex-col gap-1"
            >
              <div className="flex items-center gap-2 font-semibold">
                <Mic className="h-4 w-4 text-purple-300 animate-pulse shrink-0" />
                <span>
                  {voiceStatus.phase === 'requesting'
                    ? L('Requesting microphone permission...', 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ಕೇಳಲಾಗುತ್ತಿದೆ...', 'माइक्रोफ़ोन अनुमति मांगी जा रही है...')
                    : voiceStatus.phase === 'processing'
                      ? L('Processing recognized speech...', 'ಧ್ವನಿಯನ್ನು ಪಠ್ಯಕ್ಕೆ ಪರಿವರ್ತಿಸಲಾಗುತ್ತಿದೆ...', 'बोली गई आवाज़ को टेक्स्ट में बदला जा रहा है...')
                      : t('common.listening')}
                </span>
              </div>
              {voiceStatus.interimText && (
                <p className="text-xs text-purple-200/80 italic pl-6">
                  &ldquo;{voiceStatus.interimText}&rdquo;
                </p>
              )}
            </div>
          )}

          {voiceError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{voiceError}</span>
              </div>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                className="text-xs text-rose-300 hover:text-white cursor-pointer"
              >
                {t('common.close')}
              </button>
            </div>
          )}

          {/* Input Bar */}
          <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-end gap-3">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (voiceError) setVoiceError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={t('copilot.placeholder')}
              className="w-full sm:flex-1 min-w-0 resize-none rounded-xl border border-slate-700 bg-[#050a17] px-3.5 sm:px-4 py-3 text-base text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto shrink-0">
              <AudioTranscribeButton
                label={t('common.voiceDictation')}
                variant="purple"
                preferSpeechRecognition
                disabled={loading}
                onStatusChange={(st) => {
                  setVoiceStatus(st);
                  if (st.phase !== 'error' && st.phase !== 'idle') {
                    setVoiceError(null);
                  }
                }}
                onTranscript={(text) => {
                  setVoiceError(null);
                  setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
                }}
                onError={(msg) => setVoiceError(msg)}
              />

              <ThreeDButton
                variant="ai"
                size="md"
                onClick={handleSend}
                disabled={loading || !input.trim()}
                className="flex-1 sm:flex-initial min-h-[44px]"
                icon={<Send className="h-5 w-5" />}
              >
                {t('copilot.send')}
              </ThreeDButton>
            </div>
          </div>

          <div className="text-xs sm:text-sm text-slate-400 flex items-center gap-2">
            <Info className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>
              {L(
                'Copilot never asks for OTPs, UPI PINs, or passwords. For active monetary fraud, call 1930 immediately.',
                'ಕಾಪೈಲಟ್ ಎಂದಿಗೂ OTP, UPI PIN ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ಕೇಳುವುದಿಲ್ಲ. ಹಣ ಕಳೆದುಕೊಂಡರೆ ತಕ್ಷಣ 1930 ಕ್ಕೆ ಕರೆ ಮಾಡಿ.',
                'कोपायलट कभी भी OTP, UPI PIN या पासवर्ड नहीं मांगता। वित्तीय धोखाधड़ी होने पर तुरंत 1930 पर कॉल करें।'
              )}
            </span>
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
