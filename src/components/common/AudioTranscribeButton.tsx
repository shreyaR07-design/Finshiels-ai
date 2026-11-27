import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, RefreshCw, Upload } from 'lucide-react';
import { transcribeAudio } from '../../services/api';

interface AudioTranscribeButtonProps {
  onTranscript: (text: string, meta?: { modelName?: string }) => void;
  onError?: (message: string) => void;
  disabled?: boolean;
  label?: string;
  allowFileUpload?: boolean;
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
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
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
  disabled = false,
  label = 'Voice Input',
  allowFileUpload = false,
  variant = 'cyan',
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordingStartedAtRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const speechRecRef = useRef<any>(null);
  const browserTranscriptRef = useRef<string>('');

  const cleanupMedia = () => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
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

  const processAudioBlob = async (
    blob: Blob,
    fallbackMime: string,
    options: { isLiveRecording: boolean; fileName?: string; recordedMs?: number }
  ) => {
    if (options.isLiveRecording && typeof options.recordedMs === 'number' && options.recordedMs < 400) {
      onError?.('Recording was too brief. Hold and speak for at least 1 second before stopping.');
      return;
    }

    const minBytes = options.isLiveRecording ? 512 : 128;
    if (blob.size < minBytes) {
      onError?.('Recording was too short or empty. Please speak for at least 1 second.');
      return;
    }

    if (blob.size > 10 * 1024 * 1024) {
      onError?.('Audio file exceeds the 10 MB limit. Please record or upload a shorter clip.');
      return;
    }

    setIsTranscribing(true);
    try {
      const arrayBuffer = await blob.arrayBuffer();
      let payloadBytes: Uint8Array = new Uint8Array(arrayBuffer);
      let mimeType = inferAudioMimeType(options.fileName || '', blob.type || fallbackMime);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        try {
          const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
          if (!decoded || decoded.duration < 0.2 || decoded.length === 0) {
            onError?.('No audible speech was captured. Please speak for at least 1 second and try again.');
            return;
          }
          if (!hasAudibleSamples(decoded)) {
            onError?.('The audio clip contains only digital silence. Please check your microphone and retry.');
            return;
          }
          if (options.isLiveRecording) {
            payloadBytes = encodeMono16kWav(decoded);
            mimeType = 'audio/wav';
          }
        } catch {
          if (options.isLiveRecording) {
            onError?.('Could not capture valid audio frames from your microphone. Please check permissions and retry.');
            return;
          }
          // Uploaded clips (e.g. FLAC/OGG in Safari) may not decode in WebAudio; let backend validate container bytes
        } finally {
          void audioCtx.close().catch(() => {});
        }
      } else if (options.isLiveRecording && blob.size < 1500) {
        onError?.('Recording did not capture enough audio data. Please speak for at least 1 second.');
        return;
      }

      if (!mimeType) {
        onError?.('Unsupported audio file format. Please upload a WAV, MP3, M4A, WebM, OGG, AAC, or FLAC file.');
        return;
      }

      const base64Payload = uint8ArrayToBase64(payloadBytes);
      try {
        const res = await transcribeAudio(base64Payload, mimeType);
        onTranscript(res.transcript, { modelName: res.modelName });
      } catch (serverErr: any) {
        const localSpeech = browserTranscriptRef.current.trim();
        if (options.isLiveRecording && localSpeech) {
          onTranscript(localSpeech, { modelName: 'Browser Web Speech API' });
          return;
        }
        throw serverErr;
      }
    } catch (err: any) {
      onError?.(err?.message || 'Unable to transcribe audio right now.');
    } finally {
      browserTranscriptRef.current = '';
      setIsTranscribing(false);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupMedia();
      setIsRecording(false);
    }
  };

  const startRecording = async () => {
    if (disabled || isTranscribing || isRecording) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError?.('Microphone recording is not supported in this browser environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const activeAudioTracks = stream.getAudioTracks().filter((t) => t.readyState === 'live');
      if (activeAudioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        onError?.('No active microphone track is available. Check your microphone connection and try again.');
        return;
      }
      streamRef.current = stream;

      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const recordedMs = Date.now() - recordingStartedAtRef.current;
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        cleanupMedia();
        setIsRecording(false);
        setElapsedSeconds(0);
        void processAudioBlob(audioBlob, finalMime, {
          isLiveRecording: true,
          recordedMs,
        });
      };

      recorder.onerror = () => {
        cleanupMedia();
        setIsRecording(false);
        setElapsedSeconds(0);
        onError?.('Microphone capture encountered an error. Please try again.');
      };

      browserTranscriptRef.current = '';
      const SpeechRec =
        (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition ||
        (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = false;
          rec.lang = 'en-IN';
          rec.onresult = (event: any) => {
            const parts: string[] = [];
            for (let i = 0; i < event.results.length; i += 1) {
              const t = event.results[i]?.[0]?.transcript;
              if (typeof t === 'string' && t.trim()) parts.push(t.trim());
            }
            if (parts.length > 0) {
              browserTranscriptRef.current = parts.join(' ');
            }
          };
          rec.onerror = () => undefined;
          rec.start();
          speechRecRef.current = rec;
        } catch {
          speechRecRef.current = null;
        }
      }

      recordingStartedAtRef.current = Date.now();
      recorder.start();
      setIsRecording(true);
      setElapsedSeconds(0);

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => {
          if (prev + 1 >= 90) {
            stopRecording();
            return 90;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      cleanupMedia();
      setIsRecording(false);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        onError?.('Microphone access was denied. Please allow microphone permissions in your browser and retry.');
      } else if (err?.name === 'NotFoundError') {
        onError?.('No microphone device was detected on this system.');
      } else {
        onError?.(err?.message || 'Could not start microphone recording.');
      }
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

  return (
    <div className="inline-flex items-center gap-2">
      {isRecording ? (
        <button
          type="button"
          onClick={stopRecording}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/80 px-3.5 py-2 text-xs sm:text-sm font-bold text-rose-200 hover:bg-rose-900/80 transition-colors cursor-pointer"
          title="Stop recording and transcribe speech"
        >
          <Square className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
          <span>Stop ({formatDuration(elapsedSeconds)})</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={startRecording}
          disabled={disabled || isTranscribing}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${idleButtonClasses}`}
          title="Record audio with microphone and transcribe speech"
        >
          {isTranscribing ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>Transcribing...</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>{label}</span>
            </>
          )}
        </button>
      )}

      {allowFileUpload && !isRecording && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || isTranscribing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:border-slate-500 hover:text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title="Upload an audio clip or voicemail to transcribe"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Audio Clip</span>
          </button>
        </>
      )}
    </div>
  );
};
