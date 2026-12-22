import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isClientNeuralTtsCoolingDown,
  streamSpeechPcm,
  transcribeAudioClip,
} from '../lib/apiClient';
import { classifyLocalCommand } from '../lib/commandRouter';
import { matchWakeWord } from '../lib/wakeWord';
import type { PrimaryLanguage, VoiceChoice } from '../types/jarvis';

export type VoiceStatus =
  | 'idle'
  | 'wake-armed'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';
export type SpeechInputEngine = 'live' | 'studio';
export type TtsEngine = 'neural' | 'browser';
export type VoiceLanguageMode = 'auto' | 'en' | 'bn';

export interface VoiceDiagnostics {
  micToTranscriptMs: number | null;
  firstAudioMs: number | null;
  totalSpeakMs: number | null;
  ttsEngineUsed: string;
}

const WAKE_WORD_STORAGE_KEY = 'jarvis_wake_word_enabled';
const AUTO_FOLLOWUP_STORAGE_KEY = 'jarvis_auto_followup_enabled';
const WAKE_GREETING_STORAGE_KEY = 'jarvis_wake_greeting';
const TTS_ENGINE_STORAGE_KEY = 'jarvis_tts_engine_v2';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [idx: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Unable to encode recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function splitSpeechChunks(rawText: string): string[] {
  const clean = rawText
    .replace(/```[\s\S]*?```/g, ' Code block provided in chat. ')
    .replace(/[`*_#>]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2200);

  if (!clean) return [];

  const sentences = clean.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    const maxLen = chunks.length === 0 ? 170 : 380;

    if (!current) {
      current = trimmed;
    } else if (current.length + 1 + trimmed.length <= maxLen) {
      current = `${current} ${trimmed}`;
    } else {
      chunks.push(current);
      current = trimmed;
    }
    if (chunks.length >= 5) break;
  }

  if (current && chunks.length < 6) {
    chunks.push(current);
  }

  return chunks.length > 0 ? chunks : [clean.slice(0, 240)];
}

let sharedAudioCtx: AudioContext | null = null;
function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

let cachedEnMaleVoice: SpeechSynthesisVoice | null = null;
let cachedBnMaleVoice: SpeechSynthesisVoice | null = null;
let voicesIndexed = false;

function refreshVoiceCache(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return;
  voicesIndexed = true;
  cachedEnMaleVoice =
    voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith('en') &&
        /male|david|daniel|alex|google uk english male|mark|guy|andrew|ryan/i.test(v.name),
    ) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    null;

  cachedBnMaleVoice =
    voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith('bn') &&
        /male|pradeep|bashkar|tanmay/i.test(v.name),
    ) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('bn')) ||
    null;
}

function resolveSpeechLang(
  text: string,
  hint: 'en' | 'bn' | 'mixed',
): 'en' | 'bn' {
  if (hint === 'bn') return 'bn';
  const bnChars = (text.match(/[\u0980-\u09FF]/g) || []).length;
  if (bnChars >= 2) {
    const enChars = (text.match(/[A-Za-z]/g) || []).length;
    if (bnChars >= enChars * 0.25) return 'bn';
  }
  return 'en';
}

function getCachedVoice(lang: 'en' | 'bn' | 'mixed', sampleText = ''): SpeechSynthesisVoice | null {
  if (!voicesIndexed) refreshVoiceCache();
  const effective = sampleText ? resolveSpeechLang(sampleText, lang) : lang === 'bn' ? 'bn' : 'en';
  return effective === 'bn' ? cachedBnMaleVoice : cachedEnMaleVoice;
}

function playActivationChime(kind: 'wake' | 'done' = 'wake'): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    if (kind === 'wake') {
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    } else {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(392, now + 0.09);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch {
    // Web Audio unavailable
  }
}

export interface UseVoiceAssistantOptions {
  assistantName: string;
  preferredTitle: string;
  primaryLanguage: PrimaryLanguage;
  voiceName: VoiceChoice;
  speakingRate: number;
  onFinalTranscript: (text: string) => Promise<void> | void;
}

export function useVoiceAssistant(options: UseVoiceAssistantOptions) {
  const {
    assistantName,
    preferredTitle,
    primaryLanguage,
    voiceName,
    speakingRate,
    onFinalTranscript,
  } = options;

  const speechRecognitionSupported = Boolean(getSpeechRecognitionCtor());
  const mediaRecorderSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [micPermission, setMicPermission] = useState<MicPermissionState>(
    mediaRecorderSupported ? 'prompt' : 'unsupported',
  );
  const [inputEngine, setInputEngine] = useState<SpeechInputEngine>(
    speechRecognitionSupported ? 'live' : 'studio',
  );
  const [ttsEngine, setTtsEngineState] = useState<TtsEngine>(() => {
    try {
      const saved = localStorage.getItem(TTS_ENGINE_STORAGE_KEY);
      return saved === 'neural' ? 'neural' : 'browser';
    } catch {
      return 'browser';
    }
  });
  const setTtsEngine = useCallback((next: TtsEngine) => {
    setTtsEngineState(next);
    try {
      localStorage.setItem(TTS_ENGINE_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  }, []);
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguageMode>(primaryLanguage);
  const [continuousVoice, setContinuousVoice] = useState(false);

  const [wakeWordEnabled, setWakeWordEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WAKE_WORD_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [autoFollowUp, setAutoFollowUpState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_FOLLOWUP_STORAGE_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  const [wakeGreeting, setWakeGreetingState] = useState<string>(() => {
    try {
      return localStorage.getItem(WAKE_GREETING_STORAGE_KEY) || "Yes, I'm listening";
    } catch {
      return "Yes, I'm listening";
    }
  });

  const [autoSpeakReplies, setAutoSpeakReplies] = useState(true);
  const [inFollowUpWindow, setInFollowUpWindow] = useState(false);
  const [wakeNotice, setWakeNotice] = useState('');
  const [isTabHidden, setIsTabHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  );
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceError, setVoiceError] = useState('');
  const [diagnostics, setDiagnostics] = useState<VoiceDiagnostics>({
    micToTranscriptMs: null,
    firstAudioMs: null,
    totalSpeakMs: null,
    ttsEngineUsed: ttsEngine === 'neural' ? 'Neural Streaming PCM' : 'Instant Streaming Voice',
  });

  const setWakeWordEnabled = useCallback((next: boolean) => {
    setWakeWordEnabledState(next);
    try {
      localStorage.setItem(WAKE_WORD_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, []);

  const setAutoFollowUp = useCallback((next: boolean) => {
    setAutoFollowUpState(next);
    try {
      localStorage.setItem(AUTO_FOLLOWUP_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, []);

  const setWakeGreeting = useCallback((next: string) => {
    const clean = next.slice(0, 80);
    setWakeGreetingState(clean);
    try {
      localStorage.setItem(WAKE_GREETING_STORAGE_KEY, clean);
    } catch {
      // Ignore storage error
    }
  }, []);

  const statusRef = useRef<VoiceStatus>('idle');
  statusRef.current = status;

  const micPermissionRef = useRef<MicPermissionState>(micPermission);
  micPermissionRef.current = micPermission;

  const continuousRef = useRef(continuousVoice);
  continuousRef.current = continuousVoice;

  const wakeWordRef = useRef(wakeWordEnabled);
  wakeWordRef.current = wakeWordEnabled;

  const autoFollowUpRef = useRef(autoFollowUp);
  autoFollowUpRef.current = autoFollowUp;

  const wakeGreetingRef = useRef(wakeGreeting);
  wakeGreetingRef.current = wakeGreeting;

  const inVoiceConversationRef = useRef(false);

  const latestInterimRef = useRef('');
  const speechStartedAtRef = useRef<number | null>(null);
  const turnOriginMsRef = useRef<number | null>(null);
  const speakFirstAudioLoggedRef = useRef(false);
  const speakStartedMsRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const speechCommitTimerRef = useRef<number | null>(null);
  const followUpTimeoutRef = useRef<number | null>(null);
  const wakeNoticeTimerRef = useRef<number | null>(null);
  const wakeRestartCountRef = useRef(0);
  const wakeLastRestartAtRef = useRef(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const bargeInRecRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const meterAnalyserCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activePcmSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPcmStartTimeRef = useRef(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsSessionRef = useRef(0);
  const speakingRateRef = useRef(speakingRate);
  speakingRateRef.current = speakingRate;

  // Streaming sentence-by-sentence TTS queue state (event-driven, zero polling)
  const streamQueueRef = useRef<Array<{ text: string }>>([]);
  const streamNotifyRef = useRef<(() => void) | null>(null);
  const streamClosedRef = useRef(true);
  const streamDrainActiveRef = useRef(false);
  const streamLangRef = useRef<'en' | 'bn' | 'mixed'>('en');
  const browserPendingUtterancesRef = useRef(0);
  const browserStreamClosedRef = useRef(true);

  const onFinalTranscriptRef = useRef(onFinalTranscript);
  onFinalTranscriptRef.current = onFinalTranscript;

  useEffect(() => {
    setVoiceLanguage(primaryLanguage);
  }, [primaryLanguage]);

  // Pre-warm voices ONCE & check mic permission + visibility lifecycle
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      refreshVoiceCache();
      const synth = window.speechSynthesis;
      synth.addEventListener?.('voiceschanged', refreshVoiceCache);
    }

    const onVisibility = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (!mediaRecorderSupported) {
      setMicPermission('unsupported');
      return () => {
        document.removeEventListener('visibilitychange', onVisibility);
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoiceCache);
        }
      };
    }

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((perm) => {
          setMicPermission(perm.state as MicPermissionState);
          perm.onchange = () => {
            setMicPermission(perm.state as MicPermissionState);
          };
        })
        .catch(() => {});
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoiceCache);
      }
    };
  }, [mediaRecorderSupported]);

  const showTimedWakeNotice = useCallback((msg: string, ms = 3200) => {
    if (wakeNoticeTimerRef.current !== null) {
      clearTimeout(wakeNoticeTimerRef.current);
    }
    setWakeNotice(msg);
    if (msg) {
      wakeNoticeTimerRef.current = window.setTimeout(() => {
        setWakeNotice('');
        wakeNoticeTimerRef.current = null;
      }, ms);
    }
  }, []);

  const clearSpeechTimers = useCallback(() => {
    if (speechCommitTimerRef.current !== null) {
      clearTimeout(speechCommitTimerRef.current);
      speechCommitTimerRef.current = null;
    }
    if (followUpTimeoutRef.current !== null) {
      clearTimeout(followUpTimeoutRef.current);
      followUpTimeoutRef.current = null;
    }
  }, []);

  const stopBargeInListener = useCallback(() => {
    if (bargeInRecRef.current) {
      bargeInRecRef.current.onend = null;
      bargeInRecRef.current.onresult = null;
      try {
        bargeInRecRef.current.abort();
      } catch {
        // Ignore
      }
      bargeInRecRef.current = null;
    }
  }, []);

  const stopAudioMeter = useCallback(() => {
    clearSpeechTimers();
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (pulseTimerRef.current !== null) {
      clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (meterAnalyserCtxRef.current && meterAnalyserCtxRef.current.state !== 'closed') {
      void meterAnalyserCtxRef.current.close().catch(() => {});
      meterAnalyserCtxRef.current = null;
    }
    setAudioLevel(0);
  }, [clearSpeechTimers]);

  const startAudioMeter = useCallback(
    (stream: MediaStream, onVoiceAutoSilence?: () => void) => {
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        meterAnalyserCtxRef.current = ctx;

        const data = new Uint8Array(analyser.frequencyBinCount);
        let speechStarted = false;
        let lastSpeechAt = performance.now();
        let autoStopped = false;

        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            sum += data[i];
          }
          const avg = sum / data.length / 255;
          const level = Math.min(1, avg * 2.8);
          setAudioLevel(level);

          if (onVoiceAutoSilence && !autoStopped) {
            const now = performance.now();
            if (level >= 0.14) {
              if (!speechStarted) {
                speechStartedAtRef.current = now;
              }
              speechStarted = true;
              lastSpeechAt = now;
            } else if (speechStarted && now - lastSpeechAt >= 580) {
              autoStopped = true;
              onVoiceAutoSilence();
              return;
            }
          }

          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Progressive enhancement
      }
    },
    [],
  );

  const requestMicPermission = useCallback(async (): Promise<MediaStream | null> => {
    if (!mediaRecorderSupported) {
      setMicPermission('unsupported');
      setVoiceError('Microphone capture is not supported in this browser.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
      setVoiceError('');
      return stream;
    } catch {
      setMicPermission('denied');
      setVoiceError(
        'Microphone access was denied. Enable microphone permission in your browser site settings to talk with JARVIS.',
      );
      return null;
    }
  }, [mediaRecorderSupported]);

  const stopSpeaking = useCallback(() => {
    ttsSessionRef.current += 1;
    streamQueueRef.current = [];
    streamClosedRef.current = true;
    streamDrainActiveRef.current = false;
    browserPendingUtterancesRef.current = 0;
    browserStreamClosedRef.current = true;
    streamNotifyRef.current?.();
    streamNotifyRef.current = null;
    stopBargeInListener();

    if (pulseTimerRef.current !== null) {
      clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    for (const src of activePcmSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore
      }
    }
    activePcmSourcesRef.current.clear();
    nextPcmStartTimeRef.current = 0;

    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.src = '';
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setAudioLevel(0);
    if (statusRef.current === 'speaking') {
      setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
    }
  }, [stopBargeInListener]);

  const stopListening = useCallback(() => {
    clearSpeechTimers();
    setInFollowUpWindow(false);
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.onresult = null;
      try {
        recognitionRef.current.stop();
      } catch {
        // Already stopped
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    stopAudioMeter();
    latestInterimRef.current = '';
    setInterimTranscript('');
    if (statusRef.current === 'listening' || statusRef.current === 'wake-armed') {
      setStatus('idle');
    }
  }, [clearSpeechTimers, stopAudioMeter]);

  const speakShortAckInstant = useCallback(
    (ackPhrase: string, langMode: VoiceLanguageMode) => {
      playActivationChime('wake');
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const phrase =
          langMode === 'bn' && ackPhrase === "Yes, I'm listening"
            ? 'হ্যাঁ, আমি শুনছি।'
            : ackPhrase;
        const utter = new SpeechSynthesisUtterance(phrase);
        utter.lang = langMode === 'bn' ? 'bn-BD' : 'en-US';
        utter.rate = Math.min(1.25, Math.max(0.95, speakingRateRef.current));
        const voices = window.speechSynthesis.getVoices();
        const preferredMale = voices.find(
          (v) =>
            v.lang.toLowerCase().startsWith(langMode === 'bn' ? 'bn' : 'en') &&
            /male|david|daniel|alex|google uk english male|mark|rishi|pradeep/i.test(v.name),
        );
        if (preferredMale) utter.voice = preferredMale;
        window.speechSynthesis.speak(utter);
      } catch {
        // Non-fatal
      }
    },
    [],
  );

  const startStudioRecording = useCallback(async () => {
    const stream = await requestMicPermission();
    if (!stream) return;

    inVoiceConversationRef.current = true;
    streamRef.current = stream;
    recordedChunksRef.current = [];

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    mediaRecorderRef.current = recorder;

    startAudioMeter(stream, () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    });

    recorder.ondataavailable = (evt) => {
      if (evt.data.size > 0) {
        recordedChunksRef.current.push(evt.data);
      }
    };

    recorder.onstop = async () => {
      const blob = new Blob(recordedChunksRef.current, { type: mimeType.split(';')[0] });
      stopAudioMeter();
      mediaRecorderRef.current = null;
      if (blob.size < 350) {
        inVoiceConversationRef.current = false;
        setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
        return;
      }

      setStatus('transcribing');
      const transcribeStart = performance.now();
      try {
        const base64 = await blobToBase64(blob);
        const transcript = await transcribeAudioClip({
          audioBase64: base64,
          mimeType: blob.type || 'audio/webm',
          languageHint: voiceLanguage,
        });
        const micLatency = Math.round(
          performance.now() - (speechStartedAtRef.current ?? transcribeStart),
        );
        speechStartedAtRef.current = null;
        if (transcript.trim()) {
          setDiagnostics((d) => ({ ...d, micToTranscriptMs: micLatency }));
          setStatus('thinking');
          await onFinalTranscriptRef.current(transcript.trim());
        } else {
          inVoiceConversationRef.current = false;
          setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
          setVoiceError('No clear speech detected in the recording.');
        }
      } catch (err) {
        inVoiceConversationRef.current = false;
        setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
        setVoiceError(err instanceof Error ? err.message : 'Transcription failed.');
      }
    };

    setVoiceError('');
    setStatus('listening');
    recorder.start(100);
  }, [requestMicPermission, startAudioMeter, stopAudioMeter, voiceLanguage]);

  const startLiveSpeechRecognition = useCallback(
    (armWakeOnly: boolean, opts?: { followUp?: boolean }) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setInputEngine('studio');
        if (!armWakeOnly) {
          void startStudioRecording();
        }
        return;
      }

      // Close any previous live recognition session cleanly
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        recognitionRef.current.onresult = null;
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }
      clearSpeechTimers();

      const rec = new Ctor();
      rec.continuous = armWakeOnly;
      rec.interimResults = true;
      rec.lang = voiceLanguage === 'bn' ? 'bn-BD' : 'en-US';

      const isFollowUp = Boolean(opts?.followUp && !armWakeOnly);
      setInFollowUpWindow(isFollowUp);
      if (!armWakeOnly) {
        inVoiceConversationRef.current = true;
      }

      let collectedFinal = '';
      let committed = false;
      let speechHeardYet = false;
      latestInterimRef.current = '';
      let wakeTriggered = !armWakeOnly;

      if (!armWakeOnly) {
        pulseTimerRef.current = window.setInterval(() => {
          setAudioLevel((prev) => (prev > 0.35 ? 0.22 : 0.45));
        }, 220);

        // If entering follow-up mode automatically after a reply, gently exit to wake-armed after 7.5s silence
        if (isFollowUp) {
          followUpTimeoutRef.current = window.setTimeout(() => {
            if (!speechHeardYet && !committed) {
              committed = true;
              inVoiceConversationRef.current = false;
              setInFollowUpWindow(false);
              rec.onend = null;
              try {
                rec.stop();
              } catch {
                // Ignore
              }
              recognitionRef.current = null;
              stopAudioMeter();
              playActivationChime('done');
              setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
            }
          }, 7500);
        }
      }

      const commitRecognizedSpeech = (rawSpeech: string) => {
        if (committed) return;
        const clean = rawSpeech.trim();
        if (!clean) return;
        committed = true;
        clearSpeechTimers();
        setInFollowUpWindow(false);
        const micLatency = speechStartedAtRef.current
          ? Math.max(10, Math.round(performance.now() - speechStartedAtRef.current))
          : null;
        speechStartedAtRef.current = null;
        if (micLatency !== null) {
          setDiagnostics((d) => ({ ...d, micToTranscriptMs: micLatency }));
        }
        collectedFinal = '';
        latestInterimRef.current = '';
        rec.onend = null;
        rec.onresult = null;
        try {
          rec.stop();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
        stopAudioMeter();
        setInterimTranscript('');
        setStatus('thinking');
        void onFinalTranscriptRef.current(clean);
      };

      const activateFromStandaloneWakeWord = () => {
        if (committed) return;
        committed = true;
        clearSpeechTimers();
        rec.onend = null;
        rec.onresult = null;
        try {
          rec.abort();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
        stopAudioMeter();
        latestInterimRef.current = '';
        setInterimTranscript('');

        const personalizedAck =
          wakeGreetingRef.current.trim() ||
          (preferredTitle && preferredTitle !== 'Owner'
            ? `Yes ${preferredTitle}, I'm listening`
            : "Yes, I'm listening");

        showTimedWakeNotice(personalizedAck, 3000);
        speakShortAckInstant(personalizedAck, voiceLanguage);

        // Start command capture immediately right after wake chime/greeting begins
        window.setTimeout(() => {
          if (statusRef.current !== 'thinking') {
            startLiveSpeechRecognition(false, { followUp: false });
          }
        }, 90);
      };

      rec.onstart = () => {
        setMicPermission('granted');
      };

      rec.onresult = (event) => {
        if (committed) return;
        let segmentFinal = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            segmentFinal = `${segmentFinal} ${chunk}`.trim();
          } else {
            interim += chunk;
          }
        }

        if (armWakeOnly && !collectedFinal) {
          const rawCandidate = `${segmentFinal} ${interim}`.trim();
          const wm = matchWakeWord(rawCandidate, assistantName);
          if (!wm.matched) {
            return;
          }

          inVoiceConversationRef.current = true;
          setStatus('listening');

          if (!wm.trailingCommand) {
            latestInterimRef.current = '';
            setInterimTranscript('');
            if (speechCommitTimerRef.current !== null) {
              clearTimeout(speechCommitTimerRef.current);
            }
            if (segmentFinal && !interim) {
              activateFromStandaloneWakeWord();
              return;
            }
            speechCommitTimerRef.current = window.setTimeout(() => {
              if (!committed && !latestInterimRef.current) {
                activateFromStandaloneWakeWord();
              }
            }, 340);
            return;
          }

          if (!wakeTriggered) {
            wakeTriggered = true;
            speechStartedAtRef.current = performance.now();
            playActivationChime('wake');
            showTimedWakeNotice(`Heard "${wm.wakePhrase}"`, 1800);
          }
          if (speechCommitTimerRef.current !== null) {
            clearTimeout(speechCommitTimerRef.current);
            speechCommitTimerRef.current = null;
          }

          if (segmentFinal && !interim) {
            commitRecognizedSpeech(wm.trailingCommand);
            return;
          }
          if (segmentFinal) {
            collectedFinal = wm.trailingCommand;
            interim = '';
          } else {
            interim = wm.trailingCommand;
          }
        } else {
          if (segmentFinal) {
            collectedFinal = `${collectedFinal} ${segmentFinal}`.trim();
          }
        }

        if (!wakeTriggered && armWakeOnly) return;

        const combined = `${collectedFinal} ${interim}`.trim();
        if (combined) {
          if (!speechStartedAtRef.current) {
            speechStartedAtRef.current = performance.now();
          }
          speechHeardYet = true;
          if (followUpTimeoutRef.current !== null) {
            clearTimeout(followUpTimeoutRef.current);
            followUpTimeoutRef.current = null;
          }
        }

        latestInterimRef.current = combined;
        setInterimTranscript(combined);
        setAudioLevel(interim ? 0.8 : 0.48);

        if (collectedFinal && !interim) {
          commitRecognizedSpeech(collectedFinal);
          return;
        }

        if (combined) {
          if (speechCommitTimerRef.current !== null) {
            clearTimeout(speechCommitTimerRef.current);
          }
          const isInstantCommand = Boolean(classifyLocalCommand(combined));
          const hasEndPunct = /[.!?।]\s*$/.test(combined);
          const wordCount = combined.split(/\s+/).length;
          const commitDelayMs = isInstantCommand ? 120 : hasEndPunct || wordCount >= 3 ? 300 : 380;
          speechCommitTimerRef.current = window.setTimeout(() => {
            commitRecognizedSpeech(latestInterimRef.current);
          }, commitDelayMs);
        }
      };

      rec.onerror = (event) => {
        clearSpeechTimers();
        if (event.error === 'not-allowed') {
          setMicPermission('denied');
          setVoiceError('Microphone access denied. Enable microphone permission in site settings.');
          stopAudioMeter();
          setStatus('idle');
        } else if (
          event.error === 'audio-capture' ||
          event.error === 'network' ||
          event.error === 'service-not-allowed'
        ) {
          rec.onend = null;
          try {
            rec.abort();
          } catch {
            // Ignore
          }
          recognitionRef.current = null;
          stopAudioMeter();
          setInputEngine('studio');
          if (!armWakeOnly) {
            void startStudioRecording();
          }
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setVoiceError(`Voice recognition error: ${event.error}`);
        }
      };

      rec.onend = () => {
        clearSpeechTimers();
        const finalText = !committed ? (collectedFinal || latestInterimRef.current).trim() : '';
        stopAudioMeter();
        latestInterimRef.current = '';
        setInterimTranscript('');
        recognitionRef.current = null;

        if (finalText) {
          commitRecognizedSpeech(finalText);
          return;
        }

        if (wakeWordRef.current && statusRef.current === 'wake-armed') {
          if (document.visibilityState === 'visible') {
            const now = Date.now();
            if (now - wakeLastRestartAtRef.current < 2500) {
              wakeRestartCountRef.current += 1;
            } else {
              wakeRestartCountRef.current = 0;
            }
            wakeLastRestartAtRef.current = now;
            if (wakeRestartCountRef.current >= 5) {
              setStatus('idle');
              setVoiceError('Wake word paused temporarily because microphone restarted repeatedly.');
              return;
            }
            const delayMs = Math.min(2000, 180 + wakeRestartCountRef.current * 320);
            window.setTimeout(() => {
              if (
                wakeWordRef.current &&
                statusRef.current === 'wake-armed' &&
                document.visibilityState === 'visible'
              ) {
                startLiveSpeechRecognition(true);
              }
            }, delayMs);
          } else {
            setStatus('idle');
          }
          return;
        }

        if (statusRef.current === 'listening') {
          inVoiceConversationRef.current = false;
          setInFollowUpWindow(false);
          setStatus(
            wakeWordRef.current && document.visibilityState === 'visible' ? 'wake-armed' : 'idle',
          );
        }
      };

      recognitionRef.current = rec;
      setVoiceError('');
      setStatus(armWakeOnly ? 'wake-armed' : 'listening');

      try {
        rec.start();
      } catch {
        recognitionRef.current = null;
        if (micPermissionRef.current === 'prompt') {
          void requestMicPermission().then((stream) => {
            if (!stream) {
              setStatus('idle');
              return;
            }
            stream.getTracks().forEach((t) => t.stop());
            startLiveSpeechRecognition(armWakeOnly, opts);
          });
        } else {
          setInputEngine('studio');
          if (!armWakeOnly) void startStudioRecording();
        }
      }
    },
    [
      assistantName,
      clearSpeechTimers,
      preferredTitle,
      requestMicPermission,
      showTimedWakeNotice,
      speakShortAckInstant,
      startStudioRecording,
      stopAudioMeter,
      voiceLanguage,
    ],
  );

  // Guarded voice barge-in listener while JARVIS speaks (triggers only on "Stop" or "Hey JARVIS")
  const startSpeakingBargeInListener = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !wakeWordRef.current || micPermissionRef.current !== 'granted') return;

    stopBargeInListener();
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = voiceLanguage === 'bn' ? 'bn-BD' : 'en-US';

    rec.onresult = (event) => {
      if (statusRef.current !== 'speaking') return;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const heard = event.results[i][0].transcript.trim();
        if (!heard) continue;
        const wm = matchWakeWord(heard, assistantName);
        const cmd = classifyLocalCommand(heard);
        if (wm.matched || cmd?.type === 'stop_speaking') {
          stopSpeaking();
          if (wm.matched && wm.trailingCommand) {
            setStatus('thinking');
            void onFinalTranscriptRef.current(wm.trailingCommand);
          } else if (wm.matched) {
            startLiveSpeechRecognition(false, { followUp: false });
          }
          return;
        }
      }
    };

    rec.onerror = () => {
      stopBargeInListener();
    };

    bargeInRecRef.current = rec;
    try {
      rec.start();
    } catch {
      bargeInRecRef.current = null;
    }
  }, [
    assistantName,
    startLiveSpeechRecognition,
    stopBargeInListener,
    stopSpeaking,
    voiceLanguage,
  ]);

  const finishVoiceConversationTurn = useCallback(() => {
    stopBargeInListener();
    setAudioLevel(0);

    const shouldContinueFollowUp =
      continuousRef.current || (autoFollowUpRef.current && inVoiceConversationRef.current);

    if (shouldContinueFollowUp) {
      if (inputEngine === 'live' && speechRecognitionSupported) {
        startLiveSpeechRecognition(false, { followUp: !continuousRef.current });
      } else if (continuousRef.current) {
        void startStudioRecording();
      } else {
        inVoiceConversationRef.current = false;
        setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
      }
      return;
    }

    inVoiceConversationRef.current = false;
    if (wakeWordRef.current && speechRecognitionSupported) {
      startLiveSpeechRecognition(true);
    } else {
      setStatus('idle');
    }
  }, [
    inputEngine,
    speechRecognitionSupported,
    startLiveSpeechRecognition,
    startStudioRecording,
    stopBargeInListener,
  ]);

  const stopStudioRecordingAndSubmit = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const markTurnOrigin = useCallback((originMs: number) => {
    turnOriginMsRef.current = originMs;
    speakFirstAudioLoggedRef.current = false;
    speakStartedMsRef.current = null;
  }, []);

  const recordFirstAudioStart = useCallback((engineLabel: string) => {
    const now = performance.now();
    if (!speakFirstAudioLoggedRef.current) {
      speakFirstAudioLoggedRef.current = true;
      speakStartedMsRef.current = now;
      const firstAudio = turnOriginMsRef.current ? Math.round(now - turnOriginMsRef.current) : null;
      setDiagnostics((d) => ({
        ...d,
        firstAudioMs: firstAudio,
        totalSpeakMs: null,
        ttsEngineUsed: engineLabel,
      }));
    }
  }, []);

  const recordSpeakingCompleted = useCallback(() => {
    if (speakStartedMsRef.current !== null) {
      const totalSpeak = Math.round(performance.now() - speakStartedMsRef.current);
      setDiagnostics((d) => ({ ...d, totalSpeakMs: totalSpeak }));
    }
  }, []);

  const speakWithBrowserFallback = useCallback(
    (text: string, lang: 'en' | 'bn' | 'mixed', onDone: () => void) => {
      if (!('speechSynthesis' in window)) {
        setStatus('idle');
        onDone();
        return;
      }
      window.speechSynthesis.cancel();
      const chunks = splitSpeechChunks(text);
      if (chunks.length === 0) {
        onDone();
        return;
      }

      const cachedVoice = getCachedVoice(lang, text);
      let remaining = chunks.length;

      chunks.forEach((chunkText, idx) => {
        const effectiveChunkLang = resolveSpeechLang(chunkText, lang);
        const utterance = new SpeechSynthesisUtterance(chunkText);
        utterance.lang = effectiveChunkLang === 'bn' ? 'bn-BD' : 'en-US';
        utterance.rate = speakingRateRef.current;
        const chunkVoice = getCachedVoice(lang, chunkText) || cachedVoice;
        if (chunkVoice) utterance.voice = chunkVoice;

        utterance.onstart = () => {
          if (idx === 0) {
            recordFirstAudioStart('Instant Streaming Voice');
            setStatus('speaking');
            setAudioLevel(0.48);
            startSpeakingBargeInListener();
          }
        };
        utterance.onend = () => {
          remaining -= 1;
          if (remaining <= 0) {
            setAudioLevel(0);
            recordSpeakingCompleted();
            onDone();
          }
        };
        utterance.onerror = () => {
          remaining -= 1;
          if (remaining <= 0) {
            setAudioLevel(0);
            setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
          }
        };
        window.speechSynthesis.speak(utterance);
      });
    },
    [recordFirstAudioStart, recordSpeakingCompleted, startSpeakingBargeInListener],
  );

  // Progressive Streaming Raw PCM Player (24kHz mono L16 -> AudioContext lookahead)
  const playStreamingPcmSentence = useCallback(
    async (
      sentenceText: string,
      lang: 'en' | 'bn' | 'mixed',
      sessionId: number,
      signal: AbortSignal,
    ) => {
      const ctx = getSharedAudioContext();
      if (!ctx) {
        throw new Error('AudioContext unavailable');
      }

      let leftoverByte: number | null = null;
      let startedPlayback = false;
      nextPcmStartTimeRef.current = Math.max(nextPcmStartTimeRef.current, ctx.currentTime + 0.015);

      await streamSpeechPcm({
        text: sentenceText,
        language: lang,
        voice: voiceName,
        signal,
        onPcmChunk: (rawBytes) => {
          if (signal.aborted || ttsSessionRef.current !== sessionId) return;

          let bytes = rawBytes;
          if (leftoverByte !== null) {
            const combined = new Uint8Array(bytes.length + 1);
            combined[0] = leftoverByte;
            combined.set(bytes, 1);
            bytes = combined;
            leftoverByte = null;
          }
          if (bytes.length % 2 === 1) {
            leftoverByte = bytes[bytes.length - 1];
            bytes = bytes.subarray(0, bytes.length - 1);
          }
          const sampleCount = bytes.length / 2;
          if (sampleCount === 0) return;

          const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
          const channel = audioBuffer.getChannelData(0);
          const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          for (let i = 0; i < sampleCount; i += 1) {
            channel[i] = view.getInt16(i * 2, true) / 32768;
          }

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.playbackRate.value = speakingRateRef.current;
          source.connect(ctx.destination);

          const startAt = Math.max(ctx.currentTime + 0.01, nextPcmStartTimeRef.current);
          nextPcmStartTimeRef.current = startAt + audioBuffer.duration / speakingRateRef.current;

          if (!startedPlayback) {
            startedPlayback = true;
            recordFirstAudioStart('Neural Streaming PCM');
            setStatus('speaking');
            setAudioLevel(0.55);
            startSpeakingBargeInListener();
          }

          activePcmSourcesRef.current.add(source);
          source.onended = () => {
            activePcmSourcesRef.current.delete(source);
          };
          source.start(startAt);
        },
      });

      // Wait for scheduled tail of this sentence to finish playing cleanly
      const waitMs = Math.max(0, (nextPcmStartTimeRef.current - ctx.currentTime) * 1000);
      if (waitMs > 10 && !signal.aborted && ttsSessionRef.current === sessionId) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
    },
    [recordFirstAudioStart, startSpeakingBargeInListener, voiceName],
  );

  // Zero-polling event-driven queue drain for Neural Streaming PCM (with instant failover preserving current sentence!)
  const drainStreamTtsQueue = useCallback(
    async (sessionId: number, controller: AbortController) => {
      if (streamDrainActiveRef.current) return;
      streamDrainActiveRef.current = true;

      try {
        while (true) {
          if (controller.signal.aborted || ttsSessionRef.current !== sessionId) return;
          const nextItem = streamQueueRef.current.shift();
          if (!nextItem) {
            if (streamClosedRef.current) break;
            await new Promise<void>((resolve) => {
              streamNotifyRef.current = resolve;
            });
            streamNotifyRef.current = null;
            continue;
          }

          try {
            await playStreamingPcmSentence(
              nextItem.text,
              streamLangRef.current,
              sessionId,
              controller.signal,
            );
          } catch (err) {
            if (controller.signal.aborted || ttsSessionRef.current !== sessionId) return;
            // Preserve BOTH current sentence AND any queued sentences on failover so zero words drop!
            const remainingText = [nextItem.text, ...streamQueueRef.current.map((q) => q.text)]
              .join(' ')
              .trim();
            streamQueueRef.current = [];
            const msg = err instanceof Error ? err.message : '';
            if (msg.toLowerCase().includes('play') || msg.toLowerCase().includes('notallowed')) {
              setVoiceError('Browser blocked automatic audio playback. Click Speak on any message to play.');
              setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
              return;
            }
            if (remainingText) {
              speakWithBrowserFallback(
                remainingText,
                streamLangRef.current,
                finishVoiceConversationTurn,
              );
            } else {
              finishVoiceConversationTurn();
            }
            return;
          }
        }

        if (!controller.signal.aborted && ttsSessionRef.current === sessionId) {
          setAudioLevel(0);
          recordSpeakingCompleted();
          finishVoiceConversationTurn();
        }
      } finally {
        streamDrainActiveRef.current = false;
      }
    },
    [
      finishVoiceConversationTurn,
      playStreamingPcmSentence,
      recordSpeakingCompleted,
      speakWithBrowserFallback,
    ],
  );

  const enqueueBrowserUtterance = useCallback(
    (cleanSentence: string, sessionId: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const effectiveLang = resolveSpeechLang(cleanSentence, streamLangRef.current);
      const utter = new SpeechSynthesisUtterance(cleanSentence);
      utter.lang = effectiveLang === 'bn' ? 'bn-BD' : 'en-US';
      utter.rate = speakingRateRef.current;
      const cachedVoice = getCachedVoice(streamLangRef.current, cleanSentence);
      if (cachedVoice) utter.voice = cachedVoice;

      browserPendingUtterancesRef.current += 1;
      utter.onstart = () => {
        if (ttsSessionRef.current !== sessionId) return;
        recordFirstAudioStart('Instant Streaming Voice');
        setStatus('speaking');
        setAudioLevel(0.48);
        startSpeakingBargeInListener();
      };
      utter.onend = () => {
        if (ttsSessionRef.current !== sessionId) return;
        browserPendingUtterancesRef.current = Math.max(0, browserPendingUtterancesRef.current - 1);
        if (browserStreamClosedRef.current && browserPendingUtterancesRef.current === 0) {
          setAudioLevel(0);
          recordSpeakingCompleted();
          finishVoiceConversationTurn();
        }
      };
      utter.onerror = () => {
        if (ttsSessionRef.current !== sessionId) return;
        browserPendingUtterancesRef.current = Math.max(0, browserPendingUtterancesRef.current - 1);
        if (browserStreamClosedRef.current && browserPendingUtterancesRef.current === 0) {
          setAudioLevel(0);
          finishVoiceConversationTurn();
        }
      };

      window.speechSynthesis.speak(utter);
    },
    [
      finishVoiceConversationTurn,
      recordFirstAudioStart,
      recordSpeakingCompleted,
      startSpeakingBargeInListener,
    ],
  );

  const beginStreamingSpeech = useCallback(
    (lang: 'en' | 'bn' | 'mixed') => {
      stopSpeaking();
      const sessionId = ++ttsSessionRef.current;
      streamLangRef.current = lang;

      if (ttsEngine === 'browser' || isClientNeuralTtsCoolingDown()) {
        browserPendingUtterancesRef.current = 0;
        browserStreamClosedRef.current = false;
        setStatus('speaking');
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      streamQueueRef.current = [];
      streamClosedRef.current = false;
      setStatus('speaking');
      void drainStreamTtsQueue(sessionId, controller);
    },
    [drainStreamTtsQueue, stopSpeaking, ttsEngine],
  );

  const enqueueSpeechSentence = useCallback(
    (rawSentence: string) => {
      const clean = rawSentence
        .replace(/```[\s\S]*?```/g, ' Code block provided in chat. ')
        .replace(/[`*_#>]/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 420);
      if (!clean) return;

      if (ttsEngine === 'browser' || isClientNeuralTtsCoolingDown() || !ttsAbortRef.current) {
        if (!browserStreamClosedRef.current) {
          enqueueBrowserUtterance(clean, ttsSessionRef.current);
        }
        return;
      }

      if (streamClosedRef.current) return;
      streamQueueRef.current.push({ text: clean });
      streamNotifyRef.current?.();
      streamNotifyRef.current = null;
    },
    [enqueueBrowserUtterance, ttsEngine],
  );

  const finishStreamingSpeech = useCallback(() => {
    streamClosedRef.current = true;
    browserStreamClosedRef.current = true;
    streamNotifyRef.current?.();
    streamNotifyRef.current = null;

    if (
      (ttsEngine === 'browser' || isClientNeuralTtsCoolingDown()) &&
      browserPendingUtterancesRef.current === 0
    ) {
      setAudioLevel(0);
      recordSpeakingCompleted();
      finishVoiceConversationTurn();
    }
  }, [finishVoiceConversationTurn, recordSpeakingCompleted, ttsEngine]);

  const speakText = useCallback(
    async (text: string, lang: 'en' | 'bn' | 'mixed') => {
      stopSpeaking();
      const mySession = ++ttsSessionRef.current;

      if (ttsEngine === 'browser' || isClientNeuralTtsCoolingDown()) {
        speakWithBrowserFallback(text, lang, finishVoiceConversationTurn);
        return;
      }

      const chunks = splitSpeechChunks(text);
      if (chunks.length === 0) {
        finishVoiceConversationTurn();
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setStatus('speaking');

      try {
        for (let i = 0; i < chunks.length; i += 1) {
          if (controller.signal.aborted || ttsSessionRef.current !== mySession) return;
          try {
            await playStreamingPcmSentence(chunks[i], lang, mySession, controller.signal);
          } catch (err) {
            if (controller.signal.aborted || ttsSessionRef.current !== mySession) return;
            const remaining = chunks.slice(i).join(' ');
            const message = err instanceof Error ? err.message : '';
            if (message.toLowerCase().includes('play') || message.toLowerCase().includes('notallowed')) {
              setVoiceError('Browser blocked automatic audio playback. Click Speak on any message to play.');
              setStatus(wakeWordRef.current ? 'wake-armed' : 'idle');
            } else {
              speakWithBrowserFallback(remaining, lang, finishVoiceConversationTurn);
            }
            return;
          }
        }

        if (!controller.signal.aborted && ttsSessionRef.current === mySession) {
          setAudioLevel(0);
          recordSpeakingCompleted();
          finishVoiceConversationTurn();
        }
      } catch {
        if (!controller.signal.aborted && ttsSessionRef.current === mySession) {
          speakWithBrowserFallback(chunks.join(' '), lang, finishVoiceConversationTurn);
        }
      }
    },
    [
      finishVoiceConversationTurn,
      playStreamingPcmSentence,
      recordSpeakingCompleted,
      speakWithBrowserFallback,
      stopSpeaking,
      ttsEngine,
    ],
  );

  useEffect(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.playbackRate = speakingRate;
    }
  }, [speakingRate]);

  // Always-ready wake-word listener lifecycle
  useEffect(() => {
    if (
      wakeWordEnabled &&
      status === 'idle' &&
      speechRecognitionSupported &&
      micPermission !== 'denied' &&
      !isTabHidden
    ) {
      startLiveSpeechRecognition(true);
    } else if ((!wakeWordEnabled || isTabHidden) && status === 'wake-armed') {
      stopListening();
    }
  }, [
    isTabHidden,
    micPermission,
    speechRecognitionSupported,
    startLiveSpeechRecognition,
    status,
    stopListening,
    wakeWordEnabled,
  ]);

  const toggleVoiceCapture = useCallback(() => {
    if (status === 'speaking') {
      stopSpeaking();
      // Immediately enter listening mode on tap-to-interrupt
      if (inputEngine === 'live' && speechRecognitionSupported) {
        startLiveSpeechRecognition(false);
      } else {
        void startStudioRecording();
      }
      return;
    }
    if (status === 'listening') {
      inVoiceConversationRef.current = false;
      if (inputEngine === 'studio') {
        stopStudioRecordingAndSubmit();
      } else {
        stopListening();
      }
      return;
    }
    if (status === 'wake-armed') {
      stopListening();
    }

    if (inputEngine === 'live' && speechRecognitionSupported) {
      playActivationChime('wake');
      startLiveSpeechRecognition(false);
    } else {
      void startStudioRecording();
    }
  }, [
    inputEngine,
    speechRecognitionSupported,
    startLiveSpeechRecognition,
    startStudioRecording,
    status,
    stopListening,
    stopSpeaking,
    stopStudioRecordingAndSubmit,
  ]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      stopListening();
      if (wakeNoticeTimerRef.current !== null) {
        clearTimeout(wakeNoticeTimerRef.current);
      }
    };
  }, [stopListening, stopSpeaking]);

  return {
    status,
    setStatus,
    micPermission,
    requestMicPermission,
    inputEngine,
    setInputEngine,
    ttsEngine,
    setTtsEngine,
    voiceLanguage,
    setVoiceLanguage,
    speechRecognitionSupported,
    mediaRecorderSupported,
    continuousVoice,
    setContinuousVoice,
    wakeWordEnabled,
    setWakeWordEnabled,
    autoFollowUp,
    setAutoFollowUp,
    wakeGreeting,
    setWakeGreeting,
    inFollowUpWindow,
    wakeNotice,
    isTabHidden,
    autoSpeakReplies,
    setAutoSpeakReplies,
    interimTranscript,
    audioLevel,
    voiceError,
    setVoiceError,
    diagnostics,
    markTurnOrigin,
    toggleVoiceCapture,
    stopSpeaking,
    stopListening,
    speakText,
    beginStreamingSpeech,
    enqueueSpeechSentence,
    finishStreamingSpeech,
  };
}
