import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Bell,
  Brain,
  Film,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  Send,
  Square,
} from 'lucide-react';
import { AcousticCore, VoiceWaveform } from './AcousticCore';
import { JarvisLogo } from './JarvisLogo';
import type { VoiceStatus } from '../hooks/useVoiceAssistant';
import {
  OFFICIAL_IDENTITY,
  type Conversation,
  type OwnerProfile,
  type ResolvedPerformanceMode,
  type WorkspaceTab,
} from '../types/jarvis';

interface HomeDashboardProps {
  profile: OwnerProfile;
  conversations: Conversation[];
  memoryCount: number;
  activeNoteCount: number;
  voiceStatus: VoiceStatus;
  audioLevel: number;
  interimTranscript: string;
  wakeNotice: string;
  wakeWordEnabled: boolean;
  voiceError: string;
  performanceMode: ResolvedPerformanceMode;
  onToggleVoice: () => void;
  onStopSpeaking: () => void;
  onSubmitPrompt: (prompt: string) => void;
  onNewConversation: () => void;
  onOpenConversation: (conv: Conversation) => void;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function HomeDashboard({
  profile,
  conversations,
  memoryCount,
  activeNoteCount,
  voiceStatus,
  audioLevel,
  interimTranscript,
  wakeNotice,
  wakeWordEnabled,
  voiceError,
  performanceMode,
  onToggleVoice,
  onStopSpeaking,
  onSubmitPrompt,
  onNewConversation,
  onOpenConversation,
  onNavigateTab,
}: HomeDashboardProps) {
  const [quickDraft, setQuickDraft] = useState('');

  const isListening = voiceStatus === 'listening';
  const isSpeaking = voiceStatus === 'speaking';
  const isThinking = voiceStatus === 'thinking' || voiceStatus === 'transcribing';
  const hasError = Boolean(voiceError);

  const statusLabel = hasError
    ? voiceError
    : wakeNotice
      ? wakeNotice
      : isListening
        ? interimTranscript || 'Listening — speak naturally...'
        : isThinking
          ? `${profile.assistantName} is thinking...`
          : isSpeaking
            ? `${profile.assistantName} is speaking...`
            : wakeWordEnabled
              ? `Ready · Say "Hey ${profile.assistantName}" or tap the core`
              : 'Tap the core to speak or type a command below';

  const handleQuickSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = quickDraft.trim();
    if (!text) return;
    setQuickDraft('');
    onSubmitPrompt(text);
  };

  const recentThreads = conversations.slice(0, 4);

  const shortcuts: Array<{
    label: string;
    detail: string;
    icon: typeof MessageSquare;
    action: () => void;
  }> = [
    {
      label: 'New Chat',
      detail: 'Start a fresh thread',
      icon: Plus,
      action: onNewConversation,
    },
    {
      label: 'Image Studio',
      detail: 'Generate visuals',
      icon: ImageIcon,
      action: () => onNavigateTab('images'),
    },
    {
      label: 'Video Studio',
      detail: 'Create MP4 clips',
      icon: Film,
      action: () => onNavigateTab('videos'),
    },
    {
      label: 'Memory Vault',
      detail: `${memoryCount} saved`,
      icon: Brain,
      action: () => onNavigateTab('memory'),
    },
    {
      label: 'Notes',
      detail: `${activeNoteCount} active`,
      icon: Bell,
      action: () => onNavigateTab('notes'),
    },
  ];

  return (
    <div className="relative z-10 flex-1 overflow-y-auto px-5 md:px-10 py-6 md:py-10 animate-jarvis-enter">
      <div className="max-w-5xl mx-auto flex flex-col gap-10">
        {/* Centered Signature Identity + Greeting + 3D Robotic Core Stage */}
        <section className="flex flex-col items-center text-center pt-2 md:pt-4 gap-5">
          <div className="inline-flex items-center gap-2.5 text-slate-700 dark:text-cyan-100/90">
            <JarvisLogo size={24} />
            <span className="font-semibold tracking-[0.18em] text-sm uppercase">
              {profile.assistantName}
            </span>
          </div>

          <div className="space-y-1.5 max-w-2xl">
            <h1 className="text-3xl sm:text-4xl md:text-[42px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance leading-[1.12]">
              {getGreeting()}, {profile.preferredTitle}.
            </h1>
            <p className="text-sm md:text-[15px] text-slate-500 dark:text-slate-400">
              How can I assist you today?
            </p>
          </div>

          {/* Clickable 3D-Style Energy Core Focal Anchor */}
          <div className="relative flex flex-col items-center justify-center my-1">
            <button
              type="button"
              onClick={isSpeaking ? onStopSpeaking : onToggleVoice}
              aria-label={isSpeaking ? 'Stop speaking' : isListening ? 'Stop listening' : 'Speak to JARVIS'}
              className="group relative rounded-full p-2 cursor-pointer transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-cyan-400"
            >
              <div className="hidden sm:flex items-center justify-center">
                <AcousticCore
                  status={voiceStatus}
                  audioLevel={audioLevel}
                  size="stage"
                  performanceMode={performanceMode}
                  error={hasError}
                />
              </div>
              <div className="flex sm:hidden items-center justify-center">
                <AcousticCore
                  status={voiceStatus}
                  audioLevel={audioLevel}
                  size="hero"
                  performanceMode={performanceMode}
                  error={hasError}
                />
              </div>
            </button>

            {/* Voice Status & Live Waveform */}
            <div className="mt-3 flex flex-col items-center gap-2 min-h-[44px] max-w-lg px-2">
              <div className="flex items-center gap-2">
                <p
                  className={`text-xs sm:text-sm font-medium transition-colors ${
                    hasError
                      ? 'text-rose-600 dark:text-rose-400'
                      : isListening || isSpeaking
                        ? 'text-cyan-700 dark:text-cyan-200'
                        : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {statusLabel}
                </p>
                <VoiceWaveform
                  active={isListening || isSpeaking}
                  audioLevel={audioLevel}
                  speaking={isSpeaking}
                  performanceMode={performanceMode}
                />
              </div>

              {isSpeaking ? (
                <button
                  type="button"
                  onClick={onStopSpeaking}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-rose-400/50 bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs font-medium hover:bg-rose-500/25 transition-colors cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  Stop Speaking
                </button>
              ) : null}
            </div>
          </div>

          {/* Sleek Translucent Command & Voice Input Dock */}
          <form
            onSubmit={handleQuickSubmit}
            className="w-full max-w-2xl flex items-center gap-2.5"
          >
            <div className="flex-1 flex items-center gap-2 rounded-2xl jarvis-glass-panel px-4 py-2 focus-within:border-cyan-400/60 transition-colors">
              <input
                type="text"
                value={quickDraft}
                onChange={(e) => setQuickDraft(e.target.value)}
                placeholder={`Ask ${profile.assistantName} anything in English, বাংলা, or Banglish...`}
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none py-1.5"
              />
              <button
                type="submit"
                disabled={!quickDraft.trim()}
                aria-label="Send message"
                className="p-2 rounded-xl bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] disabled:opacity-35 transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            <div className="relative shrink-0 flex items-center justify-center">
              {isListening && performanceMode !== 'low' ? (
                <span
                  className="absolute inset-0 rounded-full border-2 border-cyan-400 animate-jarvis-mic-ripple pointer-events-none"
                  aria-hidden="true"
                />
              ) : null}
              <button
                type="button"
                onClick={isSpeaking ? onStopSpeaking : onToggleVoice}
                aria-label={isListening ? 'Stop listening' : 'Start voice conversation'}
                className={`relative w-12 h-12 rounded-full border flex items-center justify-center transition-all cursor-pointer ${
                  isListening
                    ? 'border-cyan-300 bg-cyan-400 text-[#04070d] shadow-[0_0_26px_rgba(34,211,238,0.65)]'
                    : isSpeaking
                      ? 'border-cyan-400/80 bg-cyan-950/70 text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.4)]'
                      : 'border-cyan-500/45 bg-white/85 dark:bg-[#0a1222]/90 text-cyan-700 dark:text-cyan-300 hover:border-cyan-400 hover:shadow-[0_0_20px_rgba(34,211,238,0.28)]'
                }`}
              >
                {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            </div>
          </form>

          {/* Quiet Capability Strip (unboxed, clean typographic separators) */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>Bilingual Bangla &amp; English</span>
            <span aria-hidden="true" className="text-cyan-500/40">·</span>
            <span>Real-Time Voice</span>
            <span aria-hidden="true" className="text-cyan-500/40">·</span>
            <span>Web Research</span>
            <span aria-hidden="true" className="text-cyan-500/40">·</span>
            <span>Long-Term Memory</span>
          </div>
        </section>

        {/* Quick Action Shortcuts */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Quick Actions
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {shortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className="jarvis-glass-panel jarvis-surface-hover rounded-2xl p-4 text-left flex flex-col gap-2.5 cursor-pointer group"
                >
                  <Icon className="w-4 h-4 text-cyan-600 dark:text-cyan-300 transition-transform duration-200 group-hover:scale-110" />
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.label}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {item.detail}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Recent Conversations (clean hairline rows, zero nested boxes) */}
        <section className="space-y-3 pb-4">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Recent Conversations
            </h2>
            {conversations.length > 0 ? (
              <button
                type="button"
                onClick={() => onNavigateTab('chat')}
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-600 dark:text-cyan-300 hover:underline cursor-pointer"
              >
                Open Chat
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          {recentThreads.length === 0 ? (
            <div className="jarvis-glass-panel rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No conversations yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ask a question above or tap the core to start your first session.
              </p>
            </div>
          ) : (
            <div className="jarvis-glass-panel rounded-2xl divide-y divide-slate-200/80 dark:divide-slate-800/70 overflow-hidden">
              {recentThreads.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onOpenConversation(conv)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-cyan-500/[0.05] dark:hover:bg-cyan-400/[0.05] transition-colors cursor-pointer group"
                >
                  <div className="min-w-0 flex items-center gap-3.5">
                    <MessageSquare className="w-4 h-4 text-slate-400 dark:text-cyan-400/70 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {conv.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                        <span className="capitalize">{conv.mode}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{conv.messageCount} messages</span>
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              ))}
            </div>
          )}

          <p className="text-center text-[11px] text-slate-400 dark:text-slate-500 pt-2">
            {OFFICIAL_IDENTITY.CREDIT}
          </p>
        </section>
      </div>
    </div>
  );
}
