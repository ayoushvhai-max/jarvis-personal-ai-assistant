import { Cpu, Download, Lock, Mic, ShieldCheck, Sparkles, Layers, UserCheck } from 'lucide-react';
import { OFFICIAL_IDENTITY } from '../types/jarvis';
import { AcousticCore } from './AcousticCore';

interface AboutViewProps {
  onOpenReleaseNotes?: () => void;
  onOpenDownloads?: () => void;
}

export function AboutView({ onOpenReleaseNotes, onOpenDownloads }: AboutViewProps) {
  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 animate-jarvis-enter">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="jarvis-glass-panel rounded-2xl p-6 md:p-8 flex flex-col sm:flex-row items-center gap-6">
          <AcousticCore status="idle" audioLevel={0.15} size="lg" performanceMode="high" />
          <div className="space-y-2 text-center sm:text-left">
            <p className="text-xs font-medium text-cyan-600 dark:text-cyan-300">
              Official System Identity
            </p>
            <h1 className="text-2xl font-bold tracking-[0.06em]">{OFFICIAL_IDENTITY.APP_NAME}</h1>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              {OFFICIAL_IDENTITY.CREDIT}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Publisher Display Name: {OFFICIAL_IDENTITY.PUBLISHER}
            </p>
            {onOpenReleaseNotes || onOpenDownloads ? (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                {onOpenReleaseNotes ? (
                  <button
                    type="button"
                    onClick={onOpenReleaseNotes}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Release Notes
                  </button>
                ) : null}
                {onOpenDownloads ? (
                  <button
                    type="button"
                    onClick={onOpenDownloads}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/18 text-cyan-800 dark:text-cyan-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download JARVIS
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="jarvis-glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-300">
              <UserCheck className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold">Owner &amp; Identity Model</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              JARVIS maintains an independent personal assistant identity created by {OFFICIAL_IDENTITY.INVENTOR}, recognizing its authenticated owner without delegating ownership or falsely simulating voiceprint biometrics.
            </p>
          </div>

          <div className="jarvis-glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-300">
              <Cpu className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold">Low-Latency Streaming Brain</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Uses real-time token streaming, adaptive hardware rendering modes, and automatic Gemini model fallback for bilingual Bangla, Banglish, English, document analysis, coding, and grounded web research.
            </p>
          </div>

          <div className="jarvis-glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-300">
              <Mic className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold">Two-Way Voice Architecture</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Real microphone capture with Studio Audio fallback, natural male voice synthesis, adjustable speaking rate, instant voice interruption, and optional wake-word arming.
            </p>
          </div>

          <div className="jarvis-glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-300">
              <Layers className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold">Multimodal Studios &amp; Vault</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Integrated Image Studio, Video Studio (with image-to-video motion), file &amp; PDF summarization, persistent Memory Vault, and synced Notes &amp; Reminders.
            </p>
          </div>
        </div>

        <div className="jarvis-glass-panel rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-cyan-600 dark:text-cyan-300 shrink-0" />
            <h2 className="text-sm font-semibold">Privacy, Credentials &amp; Package Integrity</h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            All owner records, conversations, memories, and notes are strictly isolated per authenticated Google account. Server API secrets never leave the backend runtime.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed flex items-start gap-2 pt-1">
            <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Distribution note: Publisher metadata is configured as {OFFICIAL_IDENTITY.PUBLISHER}. Native installer packages are never falsely marked as digitally verified until signed with an official Windows Authenticode certificate, Android release keystore, or Apple Developer certificate.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
