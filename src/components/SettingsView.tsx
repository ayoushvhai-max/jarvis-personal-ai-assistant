import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Gauge,
  LogOut,
  Mic,
  RefreshCw,
  Shield,
  Sparkles,
  Volume2,
  AlertCircle,
} from 'lucide-react';
import {
  OFFICIAL_IDENTITY,
  type OwnerProfile,
  type PerformanceSetting,
  type PrimaryLanguage,
  type ProviderSummary,
  type ResolvedPerformanceMode,
  type VoiceChoice,
} from '../types/jarvis';
import { detectHardwareCapabilities } from '../lib/performance';
import type {
  MicPermissionState,
  SpeechInputEngine,
  TtsEngine,
} from '../hooks/useVoiceAssistant';

interface SettingsViewProps {
  profile: OwnerProfile;
  providers: ProviderSummary[];
  selectedProvider: 'gemini' | 'compatible';
  onSelectProvider: (id: 'gemini' | 'compatible') => void;
  onRefreshProviders: () => Promise<void>;
  fastModel: string;
  deepModel: string;
  onChangeModels: (fast: string, deep: string) => void;
  performanceSetting: PerformanceSetting;
  resolvedPerformanceMode: ResolvedPerformanceMode;
  onChangePerformanceSetting: (setting: PerformanceSetting) => void;
  onSaveProfile: (patch: Partial<OwnerProfile>) => Promise<void>;
  onPreviewVoice: (voice: VoiceChoice, rate: number) => void;
  micPermission: MicPermissionState;
  onRequestMic: () => Promise<unknown>;
  inputEngine: SpeechInputEngine;
  onChangeInputEngine: (engine: SpeechInputEngine) => void;
  ttsEngine: TtsEngine;
  onChangeTtsEngine: (engine: TtsEngine) => void;
  speechRecognitionSupported: boolean;
  wakeWordEnabled: boolean;
  onChangeWakeWordEnabled: (enabled: boolean) => void;
  autoFollowUp: boolean;
  onChangeAutoFollowUp: (enabled: boolean) => void;
  wakeGreeting: string;
  onChangeWakeGreeting: (greeting: string) => void;
  isTabHidden: boolean;
  diagnostics?: {
    micToTranscriptMs: number | null;
    connectMs: number | null;
    ttftMs: number | null;
    totalAiMs: number | null;
    firstAudioMs: number | null;
    totalSpeakMs: number | null;
    ttsEngineUsed: string;
  };
  onOpenDownloads?: () => void;
  onOpenReleaseNotes?: () => void;
  onSignOut: () => Promise<void>;
}

const VOICE_LIST: Array<{ value: VoiceChoice; label: string }> = [
  { value: 'Charon', label: 'Charon — Male (Deep, Calm)' },
  { value: 'Fenrir', label: 'Fenrir — Male (Warm, Resonant)' },
  { value: 'Puck', label: 'Puck — Male (Crisp, Brisk)' },
  { value: 'Kore', label: 'Kore — Neutral (Studio Clear)' },
  { value: 'Zephyr', label: 'Zephyr — Neutral (Light)' },
];

const FAST_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Free Tier Default)' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Fastest)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (Legacy Free)' },
];

const DEEP_MODELS = [
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Deep Reasoning, Free Tier)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Balanced)' },
];

const PERF_OPTIONS: Array<{ value: PerformanceSetting; label: string; note: string }> = [
  { value: 'auto', label: 'Auto (Adaptive)', note: 'Matches your device CPU, RAM & motion settings' },
  { value: 'low', label: 'Low-End', note: 'Static energy core, minimal blur/glow, max battery life' },
  { value: 'balanced', label: 'Balanced', note: 'Smooth compositor rings with lightweight shadows' },
  { value: 'high', label: 'High-Performance', note: 'Full orbital particles, dual rings & glowing core' },
];

export function SettingsView({
  profile,
  providers,
  selectedProvider,
  onSelectProvider,
  onRefreshProviders,
  fastModel,
  deepModel,
  onChangeModels,
  performanceSetting,
  resolvedPerformanceMode,
  onChangePerformanceSetting,
  onSaveProfile,
  onPreviewVoice,
  micPermission,
  onRequestMic,
  inputEngine,
  onChangeInputEngine,
  ttsEngine,
  onChangeTtsEngine,
  speechRecognitionSupported,
  wakeWordEnabled,
  onChangeWakeWordEnabled,
  autoFollowUp,
  onChangeAutoFollowUp,
  wakeGreeting,
  onChangeWakeGreeting,
  isTabHidden,
  diagnostics,
  onOpenDownloads,
  onOpenReleaseNotes,
  onSignOut,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [preferredTitle, setPreferredTitle] = useState(profile.preferredTitle);
  const [assistantName, setAssistantName] = useState(profile.assistantName);
  const [primaryLanguage, setPrimaryLanguage] = useState<PrimaryLanguage>(profile.primaryLanguage);
  const [voiceName, setVoiceName] = useState<VoiceChoice>(profile.voiceName);
  const [speakingRate, setSpeakingRate] = useState(profile.speakingRate);
  const [ownerBio, setOwnerBio] = useState(profile.ownerBio);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [checkingModels, setCheckingModels] = useState(false);

  const hardware = detectHardwareCapabilities();
  const geminiSummary = providers.find((p) => p.id === 'gemini');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    try {
      await onSaveProfile({
        displayName,
        preferredTitle,
        assistantName,
        primaryLanguage,
        voiceGender: voiceName === 'Kore' || voiceName === 'Zephyr' ? 'neutral' : 'male',
        voiceName,
        speakingRate,
        ownerBio,
      });
      setSavedNotice('Owner profile and voice preferences saved.');
      window.setTimeout(() => setSavedNotice(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshModels = async () => {
    setCheckingModels(true);
    try {
      await onRefreshProviders();
    } finally {
      setCheckingModels(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
          <h1 className="text-xl font-semibold">Owner Identity & System Settings</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Manage your identity, voice engines, adaptive device performance, and AI model routing.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="jarvis-glass-panel rounded-2xl p-6 space-y-5"
        >
          <h2 className="text-base font-semibold">Owner Identity & Voice</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Owner Name
              </span>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Preferred Form of Address
              </span>
              <input
                type="text"
                required
                maxLength={60}
                value={preferredTitle}
                onChange={(e) => setPreferredTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Assistant Name
              </span>
              <input
                type="text"
                required
                maxLength={40}
                value={assistantName}
                onChange={(e) => setAssistantName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Default Language
              </span>
              <select
                value={primaryLanguage}
                onChange={(e) => setPrimaryLanguage(e.target.value as PrimaryLanguage)}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="auto">Auto-Detect (Bangla & English)</option>
                <option value="en">English</option>
                <option value="bn">Bangla (বাংলা)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                Voice Persona
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value as VoiceChoice)}
                  className="flex-1 px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                >
                  {VOICE_LIST.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onPreviewVoice(voiceName, speakingRate)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Preview Voice"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Speaking Speed
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {speakingRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.5}
                step={0.05}
                value={speakingRate}
                onChange={(e) => setSpeakingRate(Number(e.target.value))}
                className="w-full accent-cyan-500 mt-2"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Owner Bio & Context
            </span>
            <textarea
              rows={3}
              maxLength={1000}
              value={ownerBio}
              onChange={(e) => setOwnerBio(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm resize-none"
            />
          </label>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-emerald-600 dark:text-emerald-400">{savedNotice}</span>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 disabled:opacity-50 text-white dark:text-[#04070d] text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        {/* Adaptive Device Performance Mode */}
        <div className="jarvis-glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Gauge className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <h2 className="text-base font-semibold">Adaptive Device Performance</h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Active tier: {resolvedPerformanceMode} · {hardware.cores} cores
              {hardware.memoryGb ? ` · ${hardware.memoryGb} GB RAM` : ''}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PERF_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangePerformanceSetting(opt.value)}
                className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                  performanceSetting === opt.value
                    ? 'border-cyan-500 bg-cyan-50/50 dark:bg-cyan-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <p className="text-sm font-semibold">{opt.label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{opt.note}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Voice Hardware & Engines */}
        <div className="jarvis-glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Mic className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <h2 className="text-base font-semibold">Voice Hardware & Engines</h2>
            </div>
            <button
              type="button"
              onClick={() => void onRequestMic()}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {micPermission === 'granted' ? 'Microphone Ready' : 'Check Microphone'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                Voice Input Engine
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!speechRecognitionSupported}
                  onClick={() => onChangeInputEngine('live')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
                    inputEngine === 'live'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Live Speech
                </button>
                <button
                  type="button"
                  onClick={() => onChangeInputEngine('studio')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    inputEngine === 'studio'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Studio Audio
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Studio Audio records speech and transcribes mixed Bangla/English accurately on the server.
              </p>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                Speech Synthesis Engine
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeTtsEngine('browser')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    ttsEngine === 'browser'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Instant Streaming
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTtsEngine('neural')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    ttsEngine === 'neural'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Neural PCM
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Instant Streaming speaks sentences locally in ~20ms with zero API quota limits. Neural PCM streams 24kHz Gemini speech when quota is available and auto-fails over on free-tier 429 limits.
              </p>
            </div>
          </div>

          {/* Siri-Style Wake Word & Always-Ready Listening */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  Siri-Style Wake Word &amp; Always-Ready Listening
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Trigger hands-free with &ldquo;Hey {assistantName}&rdquo;, &ldquo;Hi{' '}
                  {assistantName}&rdquo;, &ldquo;Hello {assistantName}&rdquo;, or &ldquo;
                  {assistantName}&rdquo;.
                </p>
              </div>
              <span className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                {!speechRecognitionSupported
                  ? 'Live Speech Unavailable'
                  : wakeWordEnabled
                    ? isTabHidden
                      ? 'Paused (Background Tab)'
                      : 'Wake Armed'
                    : 'Manual Mic'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!speechRecognitionSupported}
                  checked={wakeWordEnabled}
                  onChange={(e) => onChangeWakeWordEnabled(e.target.checked)}
                  className="accent-cyan-500 mt-0.5 shrink-0"
                />
                <div className="text-xs space-y-0.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                    Always-Ready Wake Word
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Continuously listens locally in the open session when mic permission is granted.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFollowUp}
                  onChange={(e) => onChangeAutoFollowUp(e.target.checked)}
                  className="accent-cyan-500 mt-0.5 shrink-0"
                />
                <div className="text-xs space-y-0.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                    Natural Follow-Up Window
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Keep listening briefly after JARVIS replies so you do not have to repeat &ldquo;Hey{' '}
                    {assistantName}&rdquo;.
                  </span>
                </div>
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Personalized Wake Response
              </span>
              <input
                type="text"
                maxLength={80}
                value={wakeGreeting}
                onChange={(e) => onChangeWakeGreeting(e.target.value)}
                placeholder="Yes, I'm listening"
                className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </label>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1 leading-relaxed">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Privacy &amp; Background Listening Capability
              </p>
              <p>
                Wake-word detection uses transient browser speech recognition only while the active
                JARVIS session is open and never records, uploads, or stores background microphone
                audio. Operating systems and web browsers automatically pause microphone capture when
                a tab is minimized or backgrounded; for quickest always-ready access, keep the
                JARVIS tab visible or install the standalone Desktop/PWA bundle from Download JARVIS.
              </p>
            </div>
          </div>
        </div>

        {/* AI Provider, Live Availability & Model Strategy */}
        <div className="jarvis-glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Cpu className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <h2 className="text-base font-semibold">AI Provider & Model Routing</h2>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshModels()}
              disabled={checkingModels}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingModels ? 'animate-spin' : ''}`} />
              Check Live Availability
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            API credentials are managed strictly in server-side AI Studio Secrets (<code className="font-mono">GEMINI_API_KEY</code>) and never stored or entered in the browser.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {providers.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={!p.configured}
                onClick={() => onSelectProvider(p.id)}
                className={`text-left p-4 rounded-lg border transition-colors cursor-pointer disabled:opacity-55 ${
                  selectedProvider === p.id
                    ? 'border-cyan-500 bg-cyan-500/10 dark:bg-cyan-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{p.name}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {p.configured ? 'Configured' : 'Requires Server Secret'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{p.modelLabel}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Fast Response Model (Quick / Balanced)
              </span>
              <select
                value={fastModel}
                onChange={(e) => onChangeModels(e.target.value, deepModel)}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                {FAST_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Complex Reasoning Model (Deep Mode)
              </span>
              <select
                value={deepModel}
                onChange={(e) => onChangeModels(fastModel, e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                {DEEP_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {geminiSummary?.models && geminiSummary.models.length > 0 ? (
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Server Model Catalog & Fallback Readiness
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {geminiSummary.models.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2 text-xs"
                  >
                    {m.available ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium truncate">{m.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {m.role} · {m.tier === 'paid-tier' ? 'Paid / Billing Tier' : 'Free-Capable Tier'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              API Free Tier vs Paid Billing Limits
            </p>
            <p className="leading-relaxed">
              Free-tier Gemini keys work for real-time streaming text chat, document/image analysis, voice transcription, and grounded search within rate limits. High-quota Video Generation and Neural TTS may require a paid Gemini API billing project if free quota is exhausted; JARVIS automatically falls back cleanly without breaking your session.
            </p>
            <div className="flex flex-wrap gap-4 pt-1">
              <a
                href="https://aistudio.google.com/api-keys"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                Manage Keys in Google AI Studio
              </a>
              <a
                href="https://ai.google.dev/gemini-api/docs"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                Official Gemini API Docs
              </a>
            </div>
          </div>
        </div>

        {/* Performance Diagnostics (Last Measured Turn) */}
        {diagnostics ? (
          <div className="jarvis-glass-panel rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Gauge className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <h2 className="text-base font-semibold">Live Turn Latency Diagnostics</h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Voice: {diagnostics.ttsEngineUsed}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {[
                { label: 'Mic to Transcript', value: diagnostics.micToTranscriptMs },
                { label: 'API Connection', value: diagnostics.connectMs },
                { label: 'First AI Token', value: diagnostics.ttftMs },
                { label: 'Full AI Response', value: diagnostics.totalAiMs },
                { label: 'First Spoken Audio', value: diagnostics.firstAudioMs },
                { label: 'Total Speaking Time', value: diagnostics.totalSpeakMs },
              ].map((item) => (
                <div
                  key={item.label}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</p>
                  <p className="text-sm font-semibold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-slate-100">
                    {item.value !== null ? `${item.value} ms` : '—'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {onOpenDownloads || onOpenReleaseNotes ? (
          <div className="jarvis-glass-panel rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <h2 className="text-base font-semibold">Downloads &amp; Release Notes</h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Access verified platform installers, check What&apos;s New, and review the full
                JARVIS changelog.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenReleaseNotes ? (
                <button
                  type="button"
                  onClick={onOpenReleaseNotes}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/18 text-cyan-800 dark:text-cyan-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Release Notes
                </button>
              ) : null}
              {onOpenDownloads ? (
                <button
                  type="button"
                  onClick={onOpenDownloads}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Open Download Center
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="jarvis-glass-panel rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <h2 className="text-base font-semibold">Owner Account & Security</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified account: {profile.email} · Identity verified via Google Auth · {OFFICIAL_IDENTITY.CREDIT}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
