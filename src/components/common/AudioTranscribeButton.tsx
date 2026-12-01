import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, RefreshCw, Upload, X } from 'lucide-react';
import { transcribeAudio } from '../../services/api';
import { useLanguage } from '../../i18n/LanguageContext';
import { getLanguageMeta } from '../../i18n/types';

export type VoiceInputPhase = 'idle' | 'requesting' | 'listening' | 'processing' | 'error';

export interface VoiceStatusState {
  phase: VoiceInputPhase;
  interimText?: string;
  message?: string;
}

interface AudioTranscribeButtonProps {
  onTranscript: (
    text: string,
    meta?: { modelName?: string; source?: 'upload' | 'recording'; fileName?: string }
  ) => void;
  onError?: (message: string) => void;
  onStatusChange?: (status: VoiceStatusState) => void;
  disabled?: boolean;
  label?: string;
  allowFileUpload?: boolean;
  preferSpeechRecognition?: boolean;
  variant?: 'cyan' | 'purple';
}

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  for (const type of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function getSpeechRecognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0');
  const secs = (seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

function inferAudioMimeType(fileName: string, rawType: string): string {
  const cleanType = rawType.split(';')[0].trim().toLowerCase();
  if (cleanType && cleanType !== 'application/octet-stream') {
    if (cleanType === 'video/webm') return 'audio/webm';
    if (cleanType === 'video/mp4' || cleanType === 'audio/x-m4a' || cleanType === 'audio/m4a') {
      return 'audio/mp4';
    }
    if (cleanType === 'audio/x-wav' || cleanType === 'audio/wave' || cleanType === 'audio/vnd.wave') {
      return 'audio/wav';
    }
    if (cleanType === 'audio/mpeg') return 'audio/mp3';
    if (cleanType === 'audio/x-aac') return 'audio/aac';
    if (cleanType === 'audio/x-flac') return 'audio/flac';
    if (cleanType.startsWith('audio/') || cleanType === 'application/ogg') {
      return cleanType;
    }
  }

  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'wav':
      return 'audio/wav';
    case 'mp3':
      return 'audio/mp3';
    case 'm4a':
    case 'mp4':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'ogg':
    case 'oga':
    case 'opus':
      return 'audio/ogg';
    case 'flac':
      return 'audio/flac';
    case 'webm':
      return 'audio/webm';
    default:
      return '';
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function encodeMono16kWav(audioBuffer: AudioBuffer): Uint8Array {
  const targetSampleRate = 16000;
  const numChannels = audioBuffer.numberOfChannels;
  const inputLength = audioBuffer.length;
  const monoInput = new Float32Array(inputLength);

  for (let ch = 0; ch < numChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < inputLength; i++) {
      monoInput[i] += channelData[i] / numChannels;
    }
  }

  const ratio = audioBuffer.sampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(inputLength / ratio));
  const pcmDataSize = outputLength * 2;
  const wavBuffer = new ArrayBuffer(44 + pcmDataSize);
  const view = new DataView(wavBuffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmDataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmDataSize, true);

  let offset = 44;
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = Math.min(inputLength - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, monoInput[srcIndex]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Uint8Array(wavBuffer);
}

function hasAudibleSamples(audioBuffer: AudioBuffer): boolean {
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      if (Math.abs(data[i]) >= 1e-5) {
        return true;
      }
    }
  }
  return false;
}

export const AudioTranscribeButton: React.FC<AudioTranscribeButtonProps> = ({
  onTranscript,
  onError,
  onStatusChange,
  disabled = false,
  label,
  allowFileUpload = false,
  preferSpeechRecognition = true,
  variant = 'cyan',
}) => {
  const { language, t } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const resolvedLabel = label || t('common.voiceDictation');

  const [phase, setPhase] = useState<VoiceInputPhase>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const stopFallbackTimerRef = useRef<number | null>(null);
  const recordingStartedAtRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const speechRecRef = useRef<any>(null);
  const finalTranscriptRef = useRef<string>('');
  const interimTranscriptRef = useRef<string>('');
  const cancelledRef = useRef<boolean>(false);
  const finalizedRef = useRef<boolean>(false);

  const emitStatus = (nextPhase: VoiceInputPhase, extra?: { interimText?: string; message?: string }) => {
    setPhase(nextPhase);
    onStatusChange?.({ phase: nextPhase, ...extra });
  };

  const reportError = (message: string) => {
    emitStatus('error', { message });
    onError?.(message);
  };

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (stopFallbackTimerRef.current !== null) {
      window.clearTimeout(stopFallbackTimerRef.current);
      stopFallbackTimerRef.current = null;
    }
  };

  const cleanupMedia = () => {
    clearTimers();
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onresult = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onend = null;
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, []);

  const finalizeSpeechTranscript = () => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    clearTimers();

    const wasCancelled = cancelledRef.current;
    const combined = [finalTranscriptRef.current.trim(), interimTranscriptRef.current.trim()]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    speechRecRef.current = null;
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    setElapsedSeconds(0);

    if (wasCancelled) {
      emitStatus('idle');
      return;
    }

    if (!combined) {
      reportError(
        L(
          'No clear speech was detected. Please check your microphone and speak clearly before stopping.',
          'ಸ್ಪಷ್ಟ ಮಾತು ಪತ್ತೆಯಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೈಕ್ರೊಫೋನ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ನಿಲ್ಲಿಸುವ ಮೊದಲು ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.',
          'कोई स्पष्ट आवाज़ नहीं मिली। कृपया अपना माइक्रोफ़ोन जांचें और रुकने से पहले स्पष्ट बोलें।'
        )
      );
      return;
    }

    onTranscript(combined, { modelName: 'Browser Web Speech API', source: 'recording' });
    emitStatus('idle');
  };

  const processAudioBlob = async (
    blob: Blob,
    fallbackMime: string,
    options: { isLiveRecording: boolean; fileName?: string; recordedMs?: number }
  ) => {
    if (options.isLiveRecording && typeof options.recordedMs === 'number' && options.recordedMs < 400) {
      reportError(
        L(
          'Recording was too brief. Speak for at least 1 second before stopping.',
          'ರೆಕಾರ್ಡಿಂಗ್ ತುಂಬಾ ಚಿಕ್ಕದಾಗಿದೆ. ನಿಲ್ಲಿಸುವ ಮೊದಲು ಕನಿಷ್ಠ 1 ಸೆಕೆಂಡ್ ಮಾತನಾಡಿ.',
          'रिकॉर्डिंग बहुत छोटी थी। रोकने से पहले कम से कम 1 सेकंड बोलें।'
        )
      );
      return;
    }

    const minBytes = options.isLiveRecording ? 512 : 128;
    if (blob.size < minBytes) {
      reportError(
        options.isLiveRecording
          ? L(
              'Recording was too short or empty. Please speak for at least 1 second.',
              'ರೆಕಾರ್ಡಿಂಗ್ ತುಂಬಾ ಚಿಕ್ಕದಾಗಿದೆ ಅಥವಾ ಖಾಲಿಯಾಗಿದೆ. ಕನಿಷ್ಠ 1 ಸೆಕೆಂಡ್ ಮಾತನಾಡಿ.',
              'रिकॉर्डिंग बहुत छोटी या खाली थी। कृपया कम से कम 1 सेकंड बोलें।'
            )
          : L(
              'The uploaded audio file is empty or too short. Please choose a valid audio clip.',
              'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಆಡಿಯೋ ಫೈಲ್ ಖಾಲಿಯಾಗಿದೆ ಅಥವಾ ತುಂಬಾ ಚಿಕ್ಕದಾಗಿದೆ. ದಯವಿಟ್ಟು ಮಾನ್ಯ ಆಡಿಯೋ ಕ್ಲಿಪ್ ಆಯ್ಕೆಮಾಡಿ.',
              'अपलोड की गई ऑडियो फ़ाइल खाली या बहुत छोटी है। कृपया एक मान्य ऑडियो क्लिप चुनें।'
            )
      );
      return;
    }

    if (blob.size > 10 * 1024 * 1024) {
      reportError(
        L(
          'Audio file exceeds the 10 MB limit. Please record or upload a shorter clip.',
          'ಆಡಿಯೋ ಫೈಲ್ 10 MB ಮಿತಿಯನ್ನು ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಚಿಕ್ಕ ಕ್ಲಿಪ್ ರೆಕಾರ್ಡ್ ಮಾಡಿ ಅಥವಾ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'ऑडियो फ़ाइल 10 MB की सीमा से अधिक है। कृपया छोटी क्लिप रिकॉर्ड या अपलोड करें।'
        )
      );
      return;
    }

    let mimeType = inferAudioMimeType(options.fileName || '', blob.type || fallbackMime);
    if (!mimeType) {
      reportError(
        L(
          'Unsupported audio file format. Please upload MP3, WAV, M4A, WebM, OGG, AAC, or FLAC audio.',
          'ಬೆಂಬಲಿತವಲ್ಲದ ಆಡಿಯೋ ಫೈಲ್ ಸ್ವರೂಪ. ದಯವಿಟ್ಟು MP3, WAV, M4A, WebM, OGG, AAC ಅಥವಾ FLAC ಆಡಿಯೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'असमर्थित ऑडियो फ़ाइल प्रारूप। कृपया MP3, WAV, M4A, WebM, OGG, AAC या FLAC ऑडियो अपलोड करें।'
        )
      );
      return;
    }

    emitStatus('processing', {
      message: options.isLiveRecording
        ? L(
            'Transcribing recorded audio...',
            'ರೆಕಾರ್ಡ್ ಮಾಡಿದ ಆಡಿಯೋವನ್ನು ಪಠ್ಯಕ್ಕೆ ಪರಿವರ್ತಿಸಲಾಗುತ್ತಿದೆ...',
            'रिकॉर्ड किए गए ऑडियो को टेक्स्ट में बदला जा रहा है...'
          )
        : L(
            `Transcribing audio clip (${options.fileName || 'audio'})...`,
            `ಆಡಿಯೋ ಕ್ಲಿಪ್ (${options.fileName || 'ಆಡಿಯೋ'}) ಅನ್ನು ಪಠ್ಯಕ್ಕೆ ಪರಿವರ್ತಿಸಲಾಗುತ್ತಿದೆ...`,
            `ऑडियो क्लिप (${options.fileName || 'ऑडियो'}) को ट्रांसक्राइब किया जा रहा है...`
          ),
    });
    try {
      const arrayBuffer = await blob.arrayBuffer();
      let payloadBytes: Uint8Array = new Uint8Array(arrayBuffer);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        try {
          const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
          if (!decoded || decoded.duration < 0.2 || decoded.length === 0) {
            reportError(
              L(
                'No audible speech was captured. Please upload or record a clip with audible speech.',
                'ಕೇಳಿಸುವ ಮಾತು ಪತ್ತೆಯಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟ ಮಾತನ್ನು ಹೊಂದಿರುವ ಆಡಿಯೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ರೆಕಾರ್ಡ್ ಮಾಡಿ.',
                'कोई सुनने योग्य आवाज़ नहीं मिली। कृपया स्पष्ट आवाज़ वाली क्लिप अपलोड या रिकॉर्ड करें।'
              )
            );
            return;
          }
          if (!hasAudibleSamples(decoded)) {
            reportError(
              L(
                'The audio clip contains only silence. Please upload or record an audible speech clip.',
                'ಆಡಿಯೋ ಕ್ಲಿಪ್ ಕೇವಲ ಮೌನವನ್ನು ಹೊಂದಿದೆ. ದಯವಿಟ್ಟು ಮಾತು ಇರುವ ಆಡಿಯೋ ಕ್ಲಿಪ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
                'ऑडियो क्लिप में केवल मौन है। कृपया आवाज़ वाली ऑडियो क्लिप अपलोड या रिकॉर्ड करें।'
              )
            );
            return;
          }
          if (options.isLiveRecording) {
            payloadBytes = encodeMono16kWav(decoded);
            mimeType = 'audio/wav';
          }
        } catch {
          if (options.isLiveRecording) {
            reportError(
              L(
                'Could not capture valid audio frames from your microphone. Check permissions and retry.',
                'ನಿಮ್ಮ ಮೈಕ್ರೊಫೋನ್‌ನಿಂದ ಮಾನ್ಯ ಆಡಿಯೋ ಫ್ರೇಮ್‌ಗಳನ್ನು ಸೆರೆಹಿಡಿಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಅನುಮತಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
                'आपके माइक्रोफ़ोन से मान्य ऑडियो फ़्रेम कैप्चर नहीं हो सके। अनुमतियाँ जांचें और पुनः प्रयास करें।'
              )
            );
            return;
          }
        } finally {
          void audioCtx.close().catch(() => {});
        }
      } else if (options.isLiveRecording && blob.size < 1500) {
        reportError(
          L(
            'Recording did not capture enough audio data. Please speak for at least 1 second.',
            'ರೆಕಾರ್ಡಿಂಗ್ ಸಾಕಷ್ಟು ಆಡಿಯೋ ಡೇಟಾವನ್ನು ಸೆರೆಹಿಡಿಯಲಿಲ್ಲ. ಕನಿಷ್ಠ 1 ಸೆಕೆಂಡ್ ಮಾತನಾಡಿ.',
            'रिकॉर्डिंग में पर्याप्त ऑडियो डेटा कैप्चर नहीं हुआ। कृपया कम से कम 1 सेकंड बोलें।'
          )
        );
        return;
      }

      const base64Payload = uint8ArrayToBase64(payloadBytes);
      const res = await transcribeAudio(base64Payload, mimeType);
      onTranscript(res.transcript, {
        modelName: res.modelName,
        source: options.isLiveRecording ? 'recording' : 'upload',
        fileName: options.fileName,
      });
      emitStatus('idle');
    } catch (err: any) {
      reportError(
        err?.message ||
          L(
            'Unable to transcribe audio right now.',
            'ಈಗ ಆಡಿಯೋವನ್ನು ಪ್ರತಿಲೇಖನ ಮಾಡಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ.',
            'अभी ऑडियो ट्रांसक्राइब करने में असमर्थ।'
          )
      );
    }
  };

  const startBrowserSpeechRecognition = async (SpeechRec: any) => {
    emitStatus('requesting', { message: 'Requesting microphone permission...' });

    // Request mic permission cleanly first, then immediately release the stream so SpeechRecognition owns the mic cleanly.
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const liveTracks = tempStream.getAudioTracks().filter((t) => t.readyState === 'live');
        tempStream.getTracks().forEach((track) => track.stop());
        if (liveTracks.length === 0) {
          reportError('No active microphone track is available. Check your microphone connection and try again.');
          return;
        }
      } catch (err: any) {
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          reportError(
            'Microphone access was denied. Please allow microphone permission in your browser settings and try again.'
          );
        } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
          reportError('No microphone device was detected on this system.');
        } else if (err?.name === 'NotReadableError') {
          reportError('Your microphone is currently in use by another application.');
        } else {
          reportError(err?.message || 'Unable to access microphone.');
        }
        return;
      }
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = getLanguageMeta(language).speechLocale;

      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      cancelledRef.current = false;
      finalizedRef.current = false;
      speechRecRef.current = rec;

      rec.onstart = () => {
        setElapsedSeconds(0);
        emitStatus('listening', {
          message: L(
            'Listening... Speak clearly.',
            'ಆಲಿಸಲಾಗುತ್ತಿದೆ... ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.',
            'सुन रहा है... स्पष्ट बोलें।'
          ),
        });
        timerRef.current = window.setInterval(() => {
          setElapsedSeconds((prev) => {
            if (prev + 1 >= 90) {
              stopListening();
              return 90;
            }
            return prev + 1;
          });
        }, 1000);
      };

      rec.onresult = (event: any) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript || '';
          if (result.isFinal) {
            finalText += `${transcript} `;
          } else {
            interimText += `${transcript} `;
          }
        }
        finalTranscriptRef.current = finalText.trim();
        interimTranscriptRef.current = interimText.trim();

        const preview = [finalTranscriptRef.current, interimTranscriptRef.current]
          .filter(Boolean)
          .join(' ')
          .trim();

        emitStatus('listening', {
          interimText: preview,
          message: 'Listening... Click Stop when finished.',
        });
      };

      rec.onerror = (event: any) => {
        if (cancelledRef.current) return;
        const errCode = event?.error;
        clearTimers();
        speechRecRef.current = null;
        setElapsedSeconds(0);
        finalizedRef.current = true;

        if (errCode === 'aborted') {
          emitStatus('idle');
          return;
        }
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          reportError(
            'Microphone permission was denied for speech recognition. Please enable microphone access in your browser.'
          );
          return;
        }
        if (errCode === 'audio-capture') {
          reportError('No working microphone was detected. Check your audio input device and try again.');
          return;
        }
        if (errCode === 'no-speech') {
          // If we already captured partial words, preserve them instead of failing
          const fallbackWords = [finalTranscriptRef.current, interimTranscriptRef.current]
            .filter(Boolean)
            .join(' ')
            .trim();
          if (fallbackWords) {
            onTranscript(fallbackWords, { modelName: 'Browser Web Speech API' });
            emitStatus('idle');
            return;
          }
          reportError('No speech was detected. Please speak closer to your microphone and try again.');
          return;
        }
        if (errCode === 'network') {
          reportError(
            'Browser speech recognition could not reach its speech service. Check your connection or type your question directly.'
          );
          return;
        }
        reportError(`Voice recognition error (${errCode || 'unknown'}). Please try again or type your question.`);
      };

      rec.onend = () => {
        finalizeSpeechTranscript();
      };

      rec.start();
    } catch (err: any) {
      cleanupMedia();
      setElapsedSeconds(0);
      reportError(
        err?.message || 'Could not start browser speech recognition. Please type your question directly.'
      );
    }
  };

  const startMediaRecorderFallback = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      reportError(
        'Voice input is not supported in this browser. Please use Chrome, Edge, or Safari, or type your question.'
      );
      return;
    }

    emitStatus('requesting', { message: 'Requesting microphone permission...' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const activeAudioTracks = stream.getAudioTracks().filter((t) => t.readyState === 'live');
      if (activeAudioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        reportError('No active microphone track is available. Check your microphone connection and try again.');
        return;
      }
      streamRef.current = stream;

      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;
      cancelledRef.current = false;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current;
        const recordedMs = Date.now() - recordingStartedAtRef.current;
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        cleanupMedia();
        setElapsedSeconds(0);
        if (wasCancelled) {
          emitStatus('idle');
          return;
        }
        void processAudioBlob(audioBlob, finalMime, {
          isLiveRecording: true,
          recordedMs,
        });
      };

      recorder.onerror = () => {
        cleanupMedia();
        setElapsedSeconds(0);
        reportError('Microphone capture encountered an error. Please try again.');
      };

      recordingStartedAtRef.current = Date.now();
      recorder.start();
      setElapsedSeconds(0);
      emitStatus('listening', { message: 'Recording audio...' });

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => {
          if (prev + 1 >= 90) {
            stopListening();
            return 90;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      cleanupMedia();
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        reportError('Microphone access was denied. Please allow microphone permissions in your browser and retry.');
      } else if (err?.name === 'NotFoundError') {
        reportError('No microphone device was detected on this system.');
      } else {
        reportError(err?.message || 'Could not start microphone recording.');
      }
    }
  };

  const startListening = async () => {
    if (disabled || phase === 'listening' || phase === 'processing' || phase === 'requesting') return;

    const SpeechRec = getSpeechRecognitionCtor();
    if (preferSpeechRecognition && SpeechRec) {
      await startBrowserSpeechRecognition(SpeechRec);
      return;
    }

    if (!SpeechRec && !allowFileUpload) {
      reportError(
        'Browser speech recognition is not supported in this browser. Please type your question or try Chrome, Edge, or Safari.'
      );
      return;
    }

    await startMediaRecorderFallback();
  };

  const stopListening = () => {
    if (speechRecRef.current) {
      cancelledRef.current = false;
      emitStatus('processing', { message: 'Finalizing recognized speech...' });
      clearTimers();
      try {
        speechRecRef.current.stop();
      } catch {
        finalizeSpeechTranscript();
        return;
      }
      stopFallbackTimerRef.current = window.setTimeout(() => {
        finalizeSpeechTranscript();
      }, 700);
      return;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelledRef.current = false;
      emitStatus('processing', { message: 'Processing audio...' });
      mediaRecorderRef.current.stop();
    } else {
      cleanupMedia();
      setElapsedSeconds(0);
      emitStatus('idle');
    }
  };

  const cancelListening = () => {
    cancelledRef.current = true;
    clearTimers();
    if (speechRecRef.current) {
      try {
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      setElapsedSeconds(0);
      emitStatus('idle');
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupMedia();
      setElapsedSeconds(0);
      emitStatus('idle');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processAudioBlob(file, file.type || '', {
      isLiveRecording: false,
      fileName: file.name,
    });
  };

  const idleButtonClasses =
    variant === 'purple'
      ? 'border-purple-500/40 bg-purple-950/50 text-purple-200 hover:border-purple-400 hover:bg-purple-900/60 hover:text-white'
      : 'border-cyan-500/40 bg-cyan-950/40 text-cyan-200 hover:border-cyan-400 hover:bg-cyan-900/50 hover:text-white';

  const isListening = phase === 'listening';
  const isBusy = phase === 'processing' || phase === 'requesting';

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {isListening ? (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={stopListening}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/80 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-rose-100 hover:bg-rose-900/80 transition-colors cursor-pointer"
            title={t('common.stopListening')}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400 animate-pulse" />
            <Square className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
            <span>
              {L('Stop', 'ನಿಲ್ಲಿಸಿ', 'रोकें')} ({formatDuration(elapsedSeconds)})
            </span>
          </button>

          <button
            type="button"
            onClick={cancelListening}
            aria-label={t('common.cancel')}
            title={t('common.cancel')}
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900/90 p-2.5 text-slate-300 hover:border-slate-500 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void startListening()}
          disabled={disabled || isBusy}
          className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${idleButtonClasses}`}
          title={resolvedLabel}
        >
          {phase === 'processing' ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>{L('Processing...', 'ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲಾಗುತ್ತಿದೆ...', 'प्रोसेस हो रहा है...')}</span>
            </>
          ) : phase === 'requesting' ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>{L('Mic Access...', 'ಮೈಕ್ ಅನುಮತಿ...', 'माइक अनुमति...')}</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>{resolvedLabel}</span>
            </>
          )}
        </button>
      )}

      {allowFileUpload && !isListening && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.mp4,.ogg,.oga,.opus,.aac,.flac,.webm,audio/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || isBusy}
            aria-label={L('Upload audio clip to transcribe', 'ಆಡಿಯೋ ಕ್ಲಿಪ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ', 'ऑडियो क्लिप अपलोड करें')}
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:border-slate-500 hover:text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title={L('Upload audio clip (MP3, WAV, M4A)', 'ಆಡಿಯೋ ಕ್ಲಿಪ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ (MP3, WAV, M4A)', 'ऑडियो क्लिप अपलोड करें (MP3, WAV, M4A)')}
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">{L('Audio Clip', 'ಆಡಿಯೋ ಕ್ಲಿಪ್', 'ऑडियो क्लिप')}</span>
          </button>
        </>
      )}
    </div>
  );
};
