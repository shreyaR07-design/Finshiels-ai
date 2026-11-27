import React, { useState, useRef, useEffect } from 'react';
import {
  BotMessageSquare,
  Send,
  Sparkles,
  User,
  ShieldCheck,
  RefreshCw,
  Lightbulb,
  AlertCircle,
  Copy,
  Info,
  PhoneCall,
} from 'lucide-react';
import { sendCopilotMessage } from '../../services/api';
import { AiStatusInfo, CopilotMessage } from '../../types';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { AudioTranscribeButton } from '../common/AudioTranscribeButton';

interface SafetyCopilotModuleProps {
  initialPrompt?: string;
  aiStatus?: AiStatusInfo;
}

const DEFAULT_MESSAGES: CopilotMessage[] = [
  {
    id: 'msg-1',
    role: 'assistant',
    content:
      "Hello! I am your FinShield AI Financial Safety Copilot. I help you evaluate suspicious payment requests, understand deceptive tactics, and guide you on immediate cyber response steps.\n\n*Important Notice: I am an educational security assistant, not a financial authority or bank representative. Never share confidential PINs or OTPs.* How can I assist your security today?",
    timestamp: 'Just now',
    aiPowered: false,
    analysisMode: 'rule-based',
    modelName: 'Rule-Based Safety Engine',
  },
];

const SUGGESTED_QUESTIONS = [
  'What should I do if I accidentally clicked a phishing link?',
  'Someone on OLX asked me to scan a QR code to receive payment. Is it safe?',
  'How do I report an unauthorized UPI transaction to 1930?',
  'What is the "Digital Arrest / Fake Police" extortion scam?',
  'Can a bank ever demand my NetBanking password over phone call?',
];

export const SafetyCopilotModule: React.FC<SafetyCopilotModuleProps> = ({
  initialPrompt,
  aiStatus,
}) => {
  const [messages, setMessages] = useState<CopilotMessage[]>(() => {
    if (initialPrompt) {
      return [
        ...DEFAULT_MESSAGES,
        {
          id: 'init-user',
          role: 'user',
          content: `I analyzed this message:\n"${initialPrompt}"\nCan you give me deeper defense instructions on what to do next?`,
          timestamp: 'Just now',
        },
      ];
    }
    return DEFAULT_MESSAGES;
  });

  const [input, setInput] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  // If initialPrompt was provided on mount, trigger response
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
          timestamp: 'Just now',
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
        timestamp: 'Just now',
      },
    ]);
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userText = input.trim();
    setInput('');

    const newMessages: CopilotMessage[] = [
      ...messages,
      {
        id: `user-${Date.now()}`,
        role: 'user',
        content: userText,
        timestamp: 'Just now',
      },
    ];

    setMessages(newMessages);
    await sendHistoryToCopilot(newMessages);
  };

  const handleRetryLast = async () => {
    if (loading) return;
    await sendHistoryToCopilot(messages);
  };

  const handleSelectSuggested = (q: string) => {
    setInput(q);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-3">
            <BotMessageSquare className="h-7 w-7 text-purple-400" />
            <span>AI Financial Safety Copilot</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Real-time advisory on suspect interactions, extortion attempts, and immediate emergency incident guidance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            title={aiStatus?.reason || undefined}
            className="text-xs sm:text-sm font-mono text-purple-200 bg-purple-950/60 border border-purple-500/40 px-3.5 py-1.5 rounded-xl font-semibold shadow-sm flex items-center gap-2"
          >
            <Sparkles className="h-4 w-4 text-purple-400" />
            {aiStatus?.aiAvailable ? aiStatus.model : 'Rule-Based Safety Engine'}
          </span>
        </div>
      </div>

      {/* Suggested Questions */}
      <div>
        <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3 flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-cyan-400" />
          <span>Quick Inquiries:</span>
        </label>
        <div className="flex flex-wrap gap-2.5">
          {SUGGESTED_QUESTIONS.map((q, idx) => (
            <button
              key={idx}
              onClick={() => handleSelectSuggested(q)}
              className="rounded-xl border border-slate-800 bg-[#0c1427]/90 px-3.5 py-2 text-xs sm:text-sm text-slate-200 hover:border-purple-500/50 hover:bg-[#141538] hover:text-white transition-all text-left cursor-pointer font-medium"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Workspace */}
      <HolographicPanel
        title="Interactive Safety Consultation Chamber"
        subtitle="Conversational financial fraud analysis"
        icon={<BotMessageSquare className="h-5 w-5 text-purple-400" />}
        glow="purple"
      >
        <div className="space-y-6">
          {/* Messages Stream */}
          <div className="min-h-[380px] max-h-[520px] overflow-y-auto space-y-4 pr-2 scrollbar-none">
            {messages.map((m) => {
              const isAssistant = m.role === 'assistant';
              return (
                <div
                  key={m.id}
                  className={`flex items-start gap-3.5 ${isAssistant ? '' : 'flex-row-reverse'}`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white font-bold shadow-md ${
                      isAssistant
                        ? 'bg-gradient-to-tr from-purple-600 to-indigo-600 border border-purple-400/40'
                        : 'bg-cyan-600 border border-cyan-400/40'
                    }`}
                  >
                    {isAssistant ? <BotMessageSquare className="h-5 w-5" /> : <User className="h-5 w-5" />}
                  </div>

                  <div
                    className={`max-w-[82%] rounded-2xl p-4 sm:p-5 text-sm sm:text-base leading-relaxed ${
                      isAssistant
                        ? 'bg-slate-900/90 text-slate-100 border border-slate-800'
                        : 'bg-gradient-to-r from-cyan-950 to-blue-950 text-cyan-100 border border-cyan-500/40'
                    }`}
                  >
                    <div className="whitespace-pre-wrap font-sans">{m.content}</div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono">
                      <span>{m.timestamp}</span>
                      {isAssistant && (
                        <span
                          title={m.fallbackReason || undefined}
                          className={`flex items-center gap-1 font-semibold ${
                            m.aiPowered ? 'text-purple-300' : 'text-cyan-300'
                          }`}
                        >
                          <Sparkles
                            className={`h-3.5 w-3.5 ${
                              m.aiPowered ? 'text-purple-400' : 'text-cyan-400'
                            }`}
                          />
                          {m.modelName || (m.aiPowered ? 'AI Model' : 'Rule-Based Safety Engine')}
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
                    <span>
                      {aiStatus?.aiAvailable
                        ? `Analyzing safety context with ${aiStatus.model}...`
                        : 'Preparing deterministic safety guidance...'}
                    </span>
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
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setApiError(null)}
                  className="text-xs text-rose-300 hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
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
                Dismiss
              </button>
            </div>
          )}

          {/* Input Bar */}
          <div className="pt-4 border-t border-slate-800 flex flex-wrap sm:flex-nowrap items-center gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (voiceError) setVoiceError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSend();
              }}
              placeholder="Ask Copilot or click Speak to transcribe your question..."
              className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-sm sm:text-base text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:outline-none"
            />

            <AudioTranscribeButton
              label="Speak"
              variant="purple"
              disabled={loading}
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
              icon={<Send className="h-5 w-5" />}
            >
              Send
            </ThreeDButton>
          </div>

          <div className="text-xs sm:text-sm text-slate-400 flex items-center gap-2">
            <Info className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>Copilot responses are educational cyber guidance. For ongoing monetary losses, immediately contact 1930.</span>
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
