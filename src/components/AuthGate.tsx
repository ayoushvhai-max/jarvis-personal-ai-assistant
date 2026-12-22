import { Suspense, lazy, useState } from 'react';
import { ArrowLeft, Brain, Download, Info, Languages, Mic, ShieldCheck, Sparkles } from 'lucide-react';
import { OFFICIAL_IDENTITY } from '../types/jarvis';
import { AcousticCore, RoboticCoreBackdrop } from './AcousticCore';
import { JarvisLogo } from './JarvisLogo';

const DownloadsView = lazy(() =>
  import('./DownloadsView').then((m) => ({ default: m.DownloadsView })),
);
const ReleaseNotesView = lazy(() =>
  import('./ReleaseNotesView').then((m) => ({ default: m.ReleaseNotesView })),
);
const AboutView = lazy(() =>
  import('./AboutView').then((m) => ({ default: m.AboutView })),
);

interface AuthGateProps {
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (email: string, password: string, displayName: string) => Promise<void>;
  loading: boolean;
  error: string;
}

export function AuthGate({ onSignIn, onSignUp, loading, error }: AuthGateProps) {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [publicView, setPublicView] = useState<'home' | 'downloads' | 'releases' | 'about'>(() => {
    if (typeof window === 'undefined') return 'home';
    const path = window.location.pathname.toLowerCase();
    const page = new URLSearchParams(window.location.search).get('page');
    if (path === '/downloads' || page === 'downloads') return 'downloads';
    if (path === '/release-notes' || page === 'release-notes' || page === 'releases') return 'releases';
    if (path === '/about' || page === 'about') return 'about';
    return 'home';
  });

  if (publicView === 'downloads' || publicView === 'releases' || publicView === 'about') {
    return (
      <div className="min-h-screen jarvis-canvas text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="h-16 px-6 border-b border-slate-200/80 dark:border-slate-800/70 bg-white/80 dark:bg-[#060b16]/80 backdrop-blur-xl flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPublicView('home')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-cyan-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Sign In
            </button>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className="inline-flex items-center gap-2 text-sm font-bold tracking-[0.06em] whitespace-nowrap shrink-0">
              <JarvisLogo size={20} />
              {OFFICIAL_IDENTITY.APP_NAME}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPublicView('downloads')}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                publicView === 'downloads'
                  ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
              }`}
            >
              Downloads
            </button>
            <button
              type="button"
              onClick={() => setPublicView('releases')}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                publicView === 'releases'
                  ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
              }`}
            >
              Release Notes
            </button>
            <button
              type="button"
              onClick={() => setPublicView('about')}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                publicView === 'about'
                  ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
              }`}
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setPublicView('home')}
              className="px-4 py-1.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>
        </header>

        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500">
              Loading module...
            </div>
          }
        >
          {publicView === 'downloads' ? (
            <DownloadsView
              onOpenWebApp={() => setPublicView('home')}
              onOpenReleaseNotes={() => setPublicView('releases')}
            />
          ) : publicView === 'releases' ? (
            <ReleaseNotesView onOpenDownloads={() => setPublicView('downloads')} />
          ) : (
            <AboutView
              onOpenReleaseNotes={() => setPublicView('releases')}
              onOpenDownloads={() => setPublicView('downloads')}
            />
          )}
        </Suspense>

        <footer className="px-6 py-3.5 border-t border-slate-200/70 dark:border-slate-800/60 text-xs text-slate-500 text-center">
          {OFFICIAL_IDENTITY.APP_NAME} · {OFFICIAL_IDENTITY.CREDIT}
        </footer>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen jarvis-canvas text-slate-900 dark:text-slate-100 flex flex-col justify-between p-6 md:p-12 overflow-hidden">
      <RoboticCoreBackdrop status="idle" audioLevel={0.12} performanceMode="high" error={Boolean(error)} />

      <header className="relative z-10 max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <JarvisLogo size={26} />
          <span className="text-lg font-bold tracking-[0.12em] whitespace-nowrap shrink-0">
            {OFFICIAL_IDENTITY.APP_NAME}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPublicView('downloads')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl jarvis-glass-panel jarvis-surface-hover text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            Download JARVIS
          </button>
          <button
            type="button"
            onClick={() => setPublicView('releases')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl jarvis-glass-panel jarvis-surface-hover text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            Release Notes
          </button>
          <button
            type="button"
            onClick={() => setPublicView('about')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl jarvis-glass-panel jarvis-surface-hover text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <Info className="w-3.5 h-3.5 text-cyan-400" />
            About
          </button>
        </div>
      </header>

      <main className="relative z-10 max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center py-10">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium tracking-wide text-cyan-600 dark:text-cyan-300">
            Personal AI Operating System
          </p>
          <h1 className="text-3xl md:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white text-balance leading-[1.12]">
            Your private intelligence, voice, and memory in one system.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
            Sign in to launch your dedicated JARVIS assistant. Stream answers instantaneously, analyze
            files and documents, talk naturally in Bangla or English, and keep your memory and notes
            isolated to your verified owner account.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById('jarvis-auth-form');
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el?.querySelector('input')?.focus();
              }}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-60 text-white dark:text-[#04070d] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-[0_0_24px_rgba(34,211,238,0.22)]"
            >
              Sign in to JARVIS
            </button>
            <button
              type="button"
              onClick={() => setPublicView('downloads')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl jarvis-glass-panel jarvis-surface-hover text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-cyan-400" />
              Get Desktop &amp; Mobile Apps
            </button>
          </div>

          {error ? (
            <div className="p-3.5 rounded-xl border border-rose-400/40 bg-rose-500/10 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          ) : null}
        </div>

        <div className="lg:col-span-5 jarvis-glass-panel rounded-2xl p-6 space-y-6">
          <form
            id="jarvis-auth-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (loading) return;
              if (authMode === 'signin') void onSignIn(email, password);
              else void onSignUp(email, password, displayName);
            }}
            className="space-y-3"
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAuthMode('signin')}
                className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signin'
                    ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-200'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/[0.05]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-200'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/[0.05]'
                }`}
              >
                Create Owner Account
              </button>
            </div>

            {authMode === 'signup' ? (
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name (e.g. Ayoush Hasan Ratul)"
                autoComplete="name"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/70 dark:border-slate-700/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-500"
              />
            ) : null}

            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              autoComplete="email"
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/70 dark:border-slate-700/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-500"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={authMode === 'signup' ? 'Password (min 8 characters)' : 'Password'}
              autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
              required
              minLength={authMode === 'signup' ? 8 : undefined}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/70 dark:border-slate-700/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-500"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-60 text-white dark:text-[#04070d] text-sm font-semibold transition-colors cursor-pointer"
            >
              {loading
                ? 'Please wait...'
                : authMode === 'signin'
                  ? 'Sign In'
                  : 'Create Account & Continue'}
            </button>

            {authMode === 'signup' ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                The first account created becomes the owner account. Later accounts cannot change
                ownership or owner-only settings.
              </p>
            ) : null}

            {error ? (
              <div className="p-3 rounded-xl border border-rose-400/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            ) : null}
          </form>

          <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-slate-800/70">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Robotic Energy Core
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {OFFICIAL_IDENTITY.CREDIT}
              </p>
            </div>
            <AcousticCore status="idle" audioLevel={0.14} size="md" performanceMode="high" error={Boolean(error)} />
          </div>

          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <Brain className="w-4 h-4 text-cyan-600 dark:text-cyan-300 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Streaming Intelligence &amp; File Analysis
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  First-token streaming, persistent memory vault, synced notes, and document summarization.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mic className="w-4 h-4 text-cyan-600 dark:text-cyan-300 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Two-Way Voice &amp; Interrupt
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Real-time microphone capture, male speech synthesis, adjustable speed, and instant stop.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Languages className="w-4 h-4 text-cyan-600 dark:text-cyan-300 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Bangla, Banglish &amp; English Fluency
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Automatic language detection, translation, coding assistance, and web-grounded research.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-cyan-600 dark:text-cyan-300 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Private Owner Isolation
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Every API call and database record is bound strictly to your verified owner session.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 max-w-5xl w-full mx-auto text-xs text-slate-500 flex flex-wrap items-center justify-between gap-3">
        <span>{OFFICIAL_IDENTITY.APP_NAME} Personal AI System · {OFFICIAL_IDENTITY.CREDIT}</span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setPublicView('downloads')}
            className="hover:text-cyan-400 transition-colors cursor-pointer"
          >
            Download Center
          </button>
          <button
            type="button"
            onClick={() => setPublicView('releases')}
            className="hover:text-cyan-400 transition-colors cursor-pointer"
          >
            Release Notes
          </button>
          <button
            type="button"
            onClick={() => setPublicView('about')}
            className="hover:text-cyan-400 transition-colors cursor-pointer"
          >
            About
          </button>
        </div>
      </footer>
    </div>
  );
}
