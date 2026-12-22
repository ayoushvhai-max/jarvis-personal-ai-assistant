import { useState, type FormEvent } from 'react';
import { Volume2 } from 'lucide-react';
import type { PrimaryLanguage, VoiceChoice } from '../types/jarvis';

interface OwnerOnboardingProps {
  defaultName: string;
  email: string;
  onComplete: (data: {
    displayName: string;
    preferredTitle: string;
    assistantName: string;
    primaryLanguage: PrimaryLanguage;
    voiceGender: 'male' | 'neutral';
    voiceName: VoiceChoice;
    speakingRate: number;
    ownerBio: string;
  }) => Promise<void>;
  onPreviewVoice: (voice: VoiceChoice, rate: number) => void;
}

const VOICE_OPTIONS: Array<{ value: VoiceChoice; label: string; note: string }> = [
  { value: 'Charon', label: 'Charon (Male)', note: 'Deep, calm, authoritative' },
  { value: 'Fenrir', label: 'Fenrir (Male)', note: 'Warm, articulate, steady' },
  { value: 'Puck', label: 'Puck (Male)', note: 'Crisp, brisk, conversational' },
  { value: 'Kore', label: 'Kore (Neutral)', note: 'Clear, balanced studio tone' },
];

export function OwnerOnboarding({
  defaultName,
  email,
  onComplete,
  onPreviewVoice,
}: OwnerOnboardingProps) {
  const [displayName, setDisplayName] = useState(defaultName || '');
  const [preferredTitle, setPreferredTitle] = useState('Sir');
  const [assistantName, setAssistantName] = useState('JARVIS');
  const [primaryLanguage, setPrimaryLanguage] = useState<PrimaryLanguage>('auto');
  const [voiceName, setVoiceName] = useState<VoiceChoice>('Charon');
  const [speakingRate, setSpeakingRate] = useState(1.0);
  const [ownerBio, setOwnerBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Please enter your name so JARVIS knows how to recognize you.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onComplete({
        displayName: displayName.trim(),
        preferredTitle: preferredTitle.trim() || displayName.trim(),
        assistantName: assistantName.trim() || 'JARVIS',
        primaryLanguage,
        voiceGender: voiceName === 'Kore' || voiceName === 'Zephyr' ? 'neutral' : 'male',
        voiceName,
        speakingRate,
        ownerBio: ownerBio.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save owner profile.');
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen jarvis-canvas text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-2xl w-full jarvis-glass-panel rounded-2xl p-6 md:p-8 space-y-6 animate-jarvis-enter">
        <div className="space-y-1.5 border-b border-slate-200/80 dark:border-slate-800/70 pb-5">
          <p className="text-xs font-medium text-cyan-600 dark:text-cyan-300">
            First-Time Setup
          </p>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Configure Your Owner Identity
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Signed in as {email}. Establish how JARVIS addresses you, speaks with you, and tracks context.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Your Name (Creator &amp; Owner)
              </span>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ayoush Hasan Ratul"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Preferred Form of Address
              </span>
              <input
                type="text"
                required
                maxLength={60}
                value={preferredTitle}
                onChange={(e) => setPreferredTitle(e.target.value)}
                placeholder="e.g. Sir, Boss, or your first name"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Assistant Name
              </span>
              <input
                type="text"
                required
                maxLength={40}
                value={assistantName}
                onChange={(e) => setAssistantName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Language Preference
              </span>
              <select
                value={primaryLanguage}
                onChange={(e) => setPrimaryLanguage(e.target.value as PrimaryLanguage)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60"
              >
                <option value="auto">Auto-Detect (Bangla &amp; English)</option>
                <option value="en">English Primary</option>
                <option value="bn">Bangla Primary (বাংলা)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                AI Voice Persona
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value as VoiceChoice)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label} — {v.note}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onPreviewVoice(voiceName, speakingRate)}
                  title="Preview Voice"
                  className="px-3 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/70 hover:border-cyan-400/50 transition-colors cursor-pointer"
                >
                  <Volume2 className="w-4 h-4 text-cyan-400" />
                </button>
              </div>
            </div>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Speaking Speed
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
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
                className="w-full accent-cyan-400 mt-2"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Owner Context &amp; Focus Areas (Optional)
            </span>
            <textarea
              rows={3}
              maxLength={1000}
              value={ownerBio}
              onChange={(e) => setOwnerBio(e.target.value)}
              placeholder="e.g. Software engineer based in Dhaka working on TypeScript systems, prefers direct technical answers."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60 resize-none"
            />
          </label>

          {error ? (
            <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
          ) : null}

          <div className="flex items-center justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-60 text-white dark:text-[#04070d] text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving ? 'Initializing...' : 'Initialize JARVIS'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
