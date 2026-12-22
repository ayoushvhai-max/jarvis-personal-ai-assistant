import { Download, ExternalLink, Shield, Sparkles, X } from 'lucide-react';
import type { ReleaseNoteRecord } from '../types/jarvis';

interface WhatsNewModalProps {
  release: ReleaseNoteRecord;
  onClose: () => void;
  onViewAll: () => void;
}

export function WhatsNewModal({ release, onClose, onViewAll }: WhatsNewModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#02040a]/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="jarvis-glass-panel rounded-2xl max-w-xl w-full max-h-[82vh] flex flex-col overflow-hidden border border-cyan-400/35 shadow-[0_0_40px_rgba(34,211,238,0.16)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200/75 dark:border-slate-800/80 flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-300">
                <Sparkles className="w-3.5 h-3.5" />
                What&apos;s New in v{release.version}
              </span>
              {release.isSecurityUpdate ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                  <Shield className="w-3 h-3" />
                  Security Update
                </span>
              ) : null}
            </div>
            <h2
              id="whats-new-title"
              className="text-base md:text-lg font-semibold text-slate-900 dark:text-white"
            >
              {release.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
            aria-label="Close What's New"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {release.summary ? <p className="text-sm">{release.summary}</p> : null}

          {release.features.length > 0 ? (
            <div className="space-y-1.5">
              <p className="font-semibold text-cyan-700 dark:text-cyan-300">Highlights</p>
              <ul className="list-disc pl-5 space-y-1 marker:text-cyan-500/70">
                {release.features.slice(0, 4).map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {release.securityUpdates.length > 0 ? (
            <div className="space-y-1.5">
              <p className="font-semibold text-amber-700 dark:text-amber-300">Security Updates</p>
              <ul className="list-disc pl-5 space-y-1 marker:text-amber-500/70">
                {release.securityUpdates.slice(0, 3).map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="px-6 py-4 border-t border-slate-200/75 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onViewAll}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-semibold cursor-pointer"
          >
            Read Full Release Notes
          </button>
          <div className="flex items-center gap-2">
            {release.hasRealUpdateUrl ? (
              <a
                href={release.resolvedDownloadUrl}
                target={release.resolvedDownloadUrl.startsWith('http') ? '_blank' : undefined}
                rel={release.resolvedDownloadUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold transition-colors"
              >
                {release.resolvedDownloadUrl.startsWith('http') ? (
                  <ExternalLink className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {release.resolvedDownloadLabel || 'Update Now'}
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200/80 dark:bg-white/[0.08] hover:bg-slate-300/70 dark:hover:bg-white/[0.12] text-xs font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
