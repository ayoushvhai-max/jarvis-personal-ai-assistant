import { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-cyan-400/40 bg-cyan-500/12 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-500/20 text-xs font-medium transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install JARVIS App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-500/18 text-xs font-medium transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Add to Home Screen</span>
        </button>

        {showIOSGuide ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#02040a]/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm jarvis-glass-panel rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                  aria-label="Close guide"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="list-decimal pl-4 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>Tap the <strong>Share</strong> icon in your Safari toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch JARVIS as a full-screen app.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-xl bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-950/90 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-300" />
      <span>Offline — Cached interface active. Reconnect to send messages.</span>
    </div>
  );
}
