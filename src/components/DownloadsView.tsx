import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Apple,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Laptop,
  Monitor,
  RefreshCw,
  Shield,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteUploadedRelease,
  downloadFileWithProgress,
  fetchAdminReleaseManifest,
  fetchReleaseManifest,
  updateAdminRelease,
  uploadReleaseBinary,
} from '../lib/apiClient';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { JarvisLogo } from './JarvisLogo';
import {
  OFFICIAL_IDENTITY,
  type ReleaseArtifact,
  type ReleaseManifest,
  type ReleasePlatformId,
} from '../types/jarvis';

interface DownloadsViewProps {
  isAuthenticated?: boolean;
  onOpenWebApp?: () => void;
  onOpenReleaseNotes?: () => void;
}

type PlatformFilter = 'all' | 'windows' | 'android' | 'ios' | 'macos' | 'web';
type LegalTab = 'privacy' | 'terms' | null;

interface DownloadProgressState {
  status: 'downloading' | 'error' | 'done';
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
  verified?: boolean;
  error?: string;
}

const UPLOADABLE_IDS = new Set<ReleasePlatformId>([
  'win-exe',
  'win-msi',
  'android-apk',
  'android-aab',
  'macos-installer',
]);

const UPLOAD_ACCEPT_MAP: Record<string, string> = {
  'win-exe': '.exe,.zip',
  'win-msi': '.msi',
  'android-apk': '.apk',
  'android-aab': '.aab',
  'macos-installer': '.dmg,.pkg,.zip',
};

const FILTER_TABS: Array<{ id: PlatformFilter; label: string }> = [
  { id: 'all', label: 'All Platforms' },
  { id: 'windows', label: 'Windows' },
  { id: 'android', label: 'Android' },
  { id: 'ios', label: 'iPhone / iPad' },
  { id: 'macos', label: 'macOS' },
  { id: 'web', label: 'Web' },
];

function detectClientPlatform(): { group: PlatformFilter; label: string } {
  if (typeof navigator === 'undefined') {
    return { group: 'web', label: 'Web Browser' };
  }
  const ua = navigator.userAgent.toLowerCase();
  const platform = (navigator.platform || '').toLowerCase();
  const touchPoints = navigator.maxTouchPoints || 0;

  if (/android/.test(ua)) {
    return { group: 'android', label: 'Android' };
  }
  if (/iphone|ipad|ipod/.test(ua) || (platform.includes('mac') && touchPoints > 1)) {
    return { group: 'ios', label: 'iPhone / iPad' };
  }
  if (/win/.test(platform) || /windows/.test(ua)) {
    return { group: 'windows', label: 'Windows' };
  }
  if (/mac/.test(platform) || /macintosh/.test(ua)) {
    return { group: 'macos', label: 'macOS' };
  }
  return { group: 'web', label: 'Web Browser' };
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Pending build';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 10 || idx === 0 ? 1 : 2)} ${units[idx]}`;
}

function formatDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getPlatformIcon(art: ReleaseArtifact) {
  switch (art.id) {
    case 'win-exe':
    case 'win-msi':
      return <Monitor className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0" />;
    case 'android-apk':
    case 'android-aab':
      return <Smartphone className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0" />;
    case 'android-play':
      return <Store className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0" />;
    case 'ios-appstore':
      return <Apple className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0" />;
    case 'macos-installer':
      return <Laptop className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0" />;
    case 'web-app':
    default:
      return <Globe className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0" />;
  }
}

interface AdminDraft {
  downloadUrl: string;
  version: string;
  releaseNotes: string;
  published: boolean;
}

export function DownloadsView({
  isAuthenticated = false,
  onOpenWebApp,
  onOpenReleaseNotes,
}: DownloadsViewProps) {
  const pwa = usePWAInstall();
  const detected = useMemo(() => detectClientPlatform(), []);

  const [manifest, setManifest] = useState<ReleaseManifest | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checkedAt, setCheckedAt] = useState('');
  const [activeFilter, setActiveFilter] = useState<PlatformFilter>('all');
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [legalTab, setLegalTab] = useState<LegalTab>(null);

  const [downloadStates, setDownloadStates] = useState<Record<string, DownloadProgressState>>({});
  const abortControllersRef = useRef<Record<string, AbortController>>({});

  // Admin state — only populated & rendered after server verifies owner email
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminDrafts, setAdminDrafts] = useState<Record<string, AdminDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [adminNotice, setAdminNotice] = useState('');
  const [adminError, setAdminError] = useState('');

  const syncDraftsFromManifest = useCallback((data: ReleaseManifest) => {
    const next: Record<string, AdminDraft> = {};
    for (const art of data.artifacts) {
      const ov = data.adminOverrides?.[art.id];
      next[art.id] = {
        downloadUrl: ov?.downloadUrl ?? data.configuredUrls?.[art.id] ?? '',
        version: ov?.version ?? art.version ?? '',
        releaseNotes: ov?.releaseNotes ?? art.releaseNotes ?? '',
        published: ov?.published ?? art.published ?? false,
      };
    }
    setAdminDrafts(next);
  }, []);

  const loadManifest = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const publicData = await fetchReleaseManifest();
      setManifest(publicData);
      setCheckedAt(new Date().toLocaleTimeString());

      if (isAuthenticated) {
        const adminRes = await fetchAdminReleaseManifest();
        if (adminRes?.isAdmin && adminRes.manifest) {
          setIsAdmin(true);
          setManifest(adminRes.manifest);
          syncDraftsFromManifest(adminRes.manifest);
        } else {
          setIsAdmin(false);
        }
      } else {
        setIsAdmin(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load official release catalog.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, syncDraftsFromManifest]);

  useEffect(() => {
    void loadManifest();
  }, [loadManifest]);

  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      Object.values(controllers).forEach((ctrl) => ctrl.abort());
    };
  }, []);

  const recommendedArtifact = useMemo(() => {
    if (!manifest) return null;
    const groupMatches = manifest.artifacts.filter((a) => a.platformGroup === detected.group);
    const liveMatch = groupMatches.find((a) => a.available);
    return liveMatch || groupMatches[0] || manifest.artifacts.find((a) => a.id === 'web-app') || null;
  }, [manifest, detected.group]);

  const visibleArtifacts = useMemo(() => {
    if (!manifest) return [];
    if (activeFilter === 'all') return manifest.artifacts;
    return manifest.artifacts.filter((a) => a.platformGroup === activeFilter);
  }, [manifest, activeFilter]);

  const handleStartLocalDownload = async (art: ReleaseArtifact) => {
    if (!art.available || art.sourceType !== 'local-file') return;

    abortControllersRef.current[art.id]?.abort();
    const controller = new AbortController();
    abortControllersRef.current[art.id] = controller;

    setDownloadStates((prev) => ({
      ...prev,
      [art.id]: {
        status: 'downloading',
        loadedBytes: 0,
        totalBytes: art.sizeBytes,
        percent: art.sizeBytes > 0 ? 0 : null,
      },
    }));

    try {
      const result = await downloadFileWithProgress({
        url: art.downloadUrl,
        filename: art.filename,
        expectedSizeBytes: art.sizeBytes,
        expectedSha256: art.sha256,
        signal: controller.signal,
        onProgress: ({ loadedBytes, totalBytes, percent }) => {
          setDownloadStates((prev) => ({
            ...prev,
            [art.id]: { status: 'downloading', loadedBytes, totalBytes, percent },
          }));
        },
      });
      setDownloadStates((prev) => ({
        ...prev,
        [art.id]: {
          status: 'done',
          loadedBytes: art.sizeBytes,
          totalBytes: art.sizeBytes,
          percent: 100,
          verified: result.verified,
        },
      }));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setDownloadStates((prev) => {
          const next = { ...prev };
          delete next[art.id];
          return next;
        });
        return;
      }
      setDownloadStates((prev) => ({
        ...prev,
        [art.id]: {
          status: 'error',
          loadedBytes: 0,
          totalBytes: art.sizeBytes,
          percent: null,
          error: err instanceof Error ? err.message : 'Download interrupted. Please retry.',
        },
      }));
    } finally {
      delete abortControllersRef.current[art.id];
    }
  };

  const handleCancelDownload = (artifactId: string) => {
    abortControllersRef.current[artifactId]?.abort();
  };

  const handleCopySha = async (art: ReleaseArtifact) => {
    if (!art.sha256) return;
    try {
      await navigator.clipboard.writeText(art.sha256);
      setCopiedHashId(art.id);
      window.setTimeout(() => setCopiedHashId(null), 2000);
    } catch {
      // Clipboard blocked silently
    }
  };

  const handleOpenWebApp = () => {
    if (onOpenWebApp) {
      onOpenWebApp();
      return;
    }
    window.location.assign('/');
  };

  const handleAdminSave = async (artifactId: ReleasePlatformId) => {
    const draft = adminDrafts[artifactId];
    if (!draft) return;
    setSavingId(artifactId);
    setAdminError('');
    setAdminNotice('');
    try {
      const updated = await updateAdminRelease(artifactId, {
        downloadUrl: draft.downloadUrl.trim(),
        version: draft.version.trim(),
        releaseNotes: draft.releaseNotes.trim(),
        published: draft.published,
      });
      setManifest(updated);
      syncDraftsFromManifest(updated);
      setAdminNotice(`Updated ${artifactId} release settings.`);
      window.setTimeout(() => setAdminNotice(''), 3500);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to save release update.');
    } finally {
      setSavingId(null);
    }
  };

  const handleAdminUpload = async (artifactId: ReleasePlatformId, file: File | null) => {
    if (!file) return;
    const draft = adminDrafts[artifactId];
    setUploadingId(artifactId);
    setUploadProgress((prev) => ({ ...prev, [artifactId]: 0 }));
    setAdminError('');
    setAdminNotice('');
    try {
      const updated = await uploadReleaseBinary({
        artifactId,
        file,
        version: draft?.version,
        releaseNotes: draft?.releaseNotes,
        published: draft?.published ?? true,
        onProgress: (pct) => {
          setUploadProgress((prev) => ({ ...prev, [artifactId]: pct }));
        },
      });
      setManifest(updated);
      syncDraftsFromManifest(updated);
      setAdminNotice(`Uploaded ${file.name} and updated SHA-256 checksum.`);
      window.setTimeout(() => setAdminNotice(''), 4000);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Build upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleAdminDeleteUpload = async (artifactId: ReleasePlatformId) => {
    setSavingId(artifactId);
    setAdminError('');
    setAdminNotice('');
    try {
      const updated = await deleteUploadedRelease(artifactId);
      setManifest(updated);
      syncDraftsFromManifest(updated);
      setAdminNotice(`Removed uploaded binary for ${artifactId}.`);
      window.setTimeout(() => setAdminNotice(''), 3500);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to remove uploaded build.');
    } finally {
      setSavingId(null);
    }
  };

  const releaseNotesItems = useMemo(() => {
    if (!manifest) return [];
    return manifest.artifacts.filter((a) => a.available && a.releaseNotes);
  }, [manifest]);

  return (
    <div className="flex-1 overflow-y-auto p-5 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6 pb-8">
        {/* Official Branded Hero Banner */}
        <section className="jarvis-glass-panel rounded-2xl p-6 md:p-8 relative overflow-hidden">
          <div
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-500/12 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2.5">
                <JarvisLogo size={28} />
                <span className="text-xs font-semibold tracking-[0.14em] uppercase text-cyan-700 dark:text-cyan-300">
                  Official Download Center
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Download {manifest?.appName || OFFICIAL_IDENTITY.APP_NAME}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Install verified desktop, mobile, or instant web releases of your personal AI operating
                system. The Web App and PWA are live immediately with HTTPS and SHA-256 verification
                for all uploaded native installers.
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Publisher: {manifest?.publisher || OFFICIAL_IDENTITY.PUBLISHER}</span>
                <span aria-hidden="true">·</span>
                <span>Detected device: {detected.label}</span>
                {checkedAt ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Updated {checkedAt}</span>
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {recommendedArtifact ? (
                recommendedArtifact.sourceType === 'web-app' ? (
                  <button
                    type="button"
                    onClick={handleOpenWebApp}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Globe className="w-4 h-4" />
                    Open Web App ({detected.label})
                  </button>
                ) : recommendedArtifact.available && recommendedArtifact.sourceType === 'local-file' ? (
                  <button
                    type="button"
                    onClick={() => void handleStartLocalDownload(recommendedArtifact)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    {recommendedArtifact.actionLabel}
                  </button>
                ) : recommendedArtifact.available && recommendedArtifact.sourceType === 'external-url' ? (
                  <a
                    href={recommendedArtifact.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4" />
                    {recommendedArtifact.actionLabel}
                  </a>
                ) : null
              ) : null}

              {pwa.isInstallable && !pwa.isInstalled ? (
                <button
                  type="button"
                  onClick={() => void pwa.install()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-cyan-500/45 bg-cyan-500/10 hover:bg-cyan-500/18 text-cyan-800 dark:text-cyan-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Install PWA
                </button>
              ) : null}

              {onOpenReleaseNotes ? (
                <button
                  type="button"
                  onClick={onOpenReleaseNotes}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:border-cyan-400/50 hover:bg-slate-100 dark:hover:bg-white/[0.05] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
                  Release Notes
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => void loadManifest()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-white/[0.05] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>
        </section>

        {error ? (
          <div className="p-4 rounded-xl border border-rose-400/40 bg-rose-500/10 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadManifest()}
              className="px-3 py-1 rounded-lg border border-rose-400/40 text-xs font-semibold cursor-pointer hover:bg-rose-500/15"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Manual Platform Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            const isDetected = detected.group === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-800 dark:text-cyan-100'
                    : 'bg-white/60 dark:bg-[#080e1a]/70 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                {tab.label}
                {isDetected ? ' · This Device' : ''}
              </button>
            );
          })}
        </div>

        {/* 6 Platform Cards */}
        {loading && !manifest ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="jarvis-glass-panel rounded-2xl p-5 h-60 animate-pulse"
                aria-hidden="true"
              />
            ))}
          </div>
        ) : manifest ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleArtifacts.map((art) => {
                const isRecommended = recommendedArtifact?.id === art.id;
                const isExpanded = Boolean(expandedCards[art.id]);
                const dlState = downloadStates[art.id];
                const isDownloading = dlState?.status === 'downloading';

                return (
                  <article
                    key={art.id}
                    className={`jarvis-glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                      isRecommended
                        ? 'ring-1 ring-cyan-400/60 shadow-[0_0_24px_rgba(34,211,238,0.12)]'
                        : ''
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                            {getPlatformIcon(art)}
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {art.title}
                            </h2>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {art.formatLabel}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                            art.available
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-cyan-700 dark:text-cyan-300'
                          }`}
                        >
                          {art.available
                            ? art.sourceType === 'web-app'
                              ? 'Live Now'
                              : 'Verified Build'
                            : art.isStoreLink
                              ? 'Pending Listing'
                              : 'Not Published'}
                        </span>
                      </div>

                      {isRecommended ? (
                        <p className="text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                          Recommended for your device ({detected.label})
                        </p>
                      ) : null}

                      {/* File Metadata */}
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                        <div>
                          <dt className="text-slate-400">Version</dt>
                          <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {art.version ? `v${art.version}` : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Size</dt>
                          <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {art.sourceType === 'web-app'
                              ? 'Instant Web'
                              : art.sourceType === 'external-url' && !art.sizeBytes
                                ? art.isStoreLink
                                  ? 'Store Listing'
                                  : 'External Host'
                                : art.sizeBytes > 0
                                  ? formatBytes(art.sizeBytes)
                                  : '—'}
                          </dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-slate-400">File / Channel</dt>
                          <dd className="font-mono text-slate-700 dark:text-slate-200 truncate">
                            {art.filename || art.formatLabel}
                          </dd>
                        </div>
                        {art.updatedAt ? (
                          <div className="col-span-2">
                            <dt className="text-slate-400">Updated</dt>
                            <dd className="tabular-nums text-slate-600 dark:text-slate-300">
                              {formatDate(art.updatedAt)}
                            </dd>
                          </div>
                        ) : null}
                      </dl>

                      {art.sha256 ? (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100/80 dark:bg-[#04070d]/80 border border-slate-200/70 dark:border-slate-800/80">
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            SHA-256: {art.sha256}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopySha(art)}
                            className="text-slate-400 hover:text-cyan-400 cursor-pointer shrink-0"
                            title="Copy SHA-256 checksum"
                            aria-label="Copy SHA-256 checksum"
                          >
                            {copiedHashId === art.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : null}

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed flex items-start gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-500" />
                        <span>{art.signingNote}</span>
                      </p>

                      {/* Expandable Requirements & Installation Steps */}
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCards((prev) => ({ ...prev, [art.id]: !prev[art.id] }))
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-cyan-700 dark:text-cyan-400 hover:underline cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              Hide requirements &amp; steps
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              Requirements &amp; install steps
                            </>
                          )}
                        </button>

                        {isExpanded ? (
                          <div className="mt-3 pt-3 border-t border-slate-200/60 dark:border-slate-800/70 space-y-3 text-xs text-slate-600 dark:text-slate-300">
                            <div>
                              <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                                System Requirements
                              </p>
                              <ul className="list-disc pl-4 space-y-1 text-[11px]">
                                {art.systemRequirements.map((req, idx) => (
                                  <li key={idx}>{req}</li>
                                ))}
                              </ul>
                            </div>
                            <div>
                              <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                                Installation Instructions
                              </p>
                              <ol className="list-decimal pl-4 space-y-1 text-[11px] leading-relaxed">
                                {art.installSteps.map((step, idx) => (
                                  <li key={idx}>{step}</li>
                                ))}
                              </ol>
                            </div>
                            {art.releaseNotes ? (
                              <div>
                                <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                                  Release Notes
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                                  {art.releaseNotes}
                                </p>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Action Area */}
                    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2.5">
                      {!art.published && isAdmin ? (
                        <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          Draft (hidden from public until published)
                        </p>
                      ) : null}

                      {art.sourceType === 'web-app' ? (
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={handleOpenWebApp}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            {art.actionLabel}
                          </button>
                          {pwa.isInstallable && !pwa.isInstalled ? (
                            <button
                              type="button"
                              onClick={() => void pwa.install()}
                              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-cyan-500/35 hover:bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 text-xs font-medium cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Install as Standalone App
                            </button>
                          ) : null}
                        </div>
                      ) : art.available && art.sourceType === 'local-file' ? (
                        <div className="space-y-2">
                          {isDownloading ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                                <span>
                                  Downloading{' '}
                                  {dlState.percent !== null ? `${dlState.percent}%` : '...'}
                                </span>
                                <span>
                                  {formatBytes(dlState.loadedBytes)}
                                  {dlState.totalBytes > 0
                                    ? ` / ${formatBytes(dlState.totalBytes)}`
                                    : ''}
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-cyan-500 transition-all duration-150"
                                  style={{ width: `${dlState.percent ?? 35}%` }}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCancelDownload(art.id)}
                                className="w-full py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer"
                              >
                                Cancel Download
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleStartLocalDownload(art)}
                                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                {dlState?.status === 'error' ? 'Retry Download' : art.actionLabel}
                              </button>
                              {dlState?.status === 'done' ? (
                                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  {dlState.verified
                                    ? 'Download complete — SHA-256 verified.'
                                    : 'Download complete.'}
                                </p>
                              ) : null}
                              {dlState?.status === 'error' ? (
                                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                                  {dlState.error || 'Download interrupted.'}
                                </p>
                              ) : null}
                            </>
                          )}
                        </div>
                      ) : art.available && art.sourceType === 'external-url' ? (
                        <a
                          href={art.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {art.actionLabel}
                        </a>
                      ) : (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={handleOpenWebApp}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/18 text-cyan-800 dark:text-cyan-200 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            Launch Web App Now
                          </button>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {art.buildNote}
                          </p>
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAdminOpen(true);
                                window.setTimeout(() => {
                                  document.getElementById(`admin-release-${art.id}`)?.scrollIntoView({
                                    behavior: 'smooth',
                                    block: 'center',
                                  });
                                }, 80);
                              }}
                              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cyan-700 dark:text-cyan-300 hover:underline cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                              Manage in Owner Panel
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Release Information & Notes */}
            {releaseNotesItems.length > 0 ? (
              <section className="jarvis-glass-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                  <h2 className="text-sm font-semibold">Latest Release Notes</h2>
                </div>
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {releaseNotesItems.map((item) => (
                    <div key={item.id} className="py-3 first:pt-1 last:pb-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.title} {item.version ? `· v${item.version}` : ''}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatDate(item.updatedAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.releaseNotes}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Security Transparency & Legal Links */}
            <section className="jarvis-glass-panel rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1 max-w-3xl">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                  <h2 className="text-sm font-semibold">Code Signing &amp; Distribution Policy</h2>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {manifest.signingRequirementsNote}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setLegalTab('privacy')}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:border-cyan-400/50 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => setLegalTab('terms')}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:border-cyan-400/50 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  Terms of Service
                </button>
              </div>
            </section>

            {/* Admin-Only Release Management (ONLY rendered after server verifies owner email) */}
            {isAdmin ? (
              <section className="jarvis-glass-panel rounded-2xl p-5 space-y-4 border-cyan-500/35">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Upload className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                      <h2 className="text-sm font-semibold">Owner Release Management</h2>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Upload installer packages (up to 210 MB), configure verified HTTPS links, edit
                      versions &amp; release notes, or publish/unpublish platform builds.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdminOpen((v) => !v)}
                    className="px-3.5 py-2 rounded-xl bg-cyan-600/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {adminOpen ? 'Hide Manager' : 'Manage Releases'}
                  </button>
                </div>

                {adminError ? (
                  <div className="p-3 rounded-xl border border-rose-400/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                    {adminError}
                  </div>
                ) : null}

                {adminNotice ? (
                  <div className="p-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                    {adminNotice}
                  </div>
                ) : null}

                {adminOpen ? (
                  <div className="space-y-4 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
                    {manifest.artifacts.map((art) => {
                      const draft = adminDrafts[art.id] || {
                        downloadUrl: '',
                        version: art.version || '',
                        releaseNotes: art.releaseNotes || '',
                        published: art.published,
                      };
                      const canUpload = UPLOADABLE_IDS.has(art.id);
                      const isSaving = savingId === art.id;
                      const isUploading = uploadingId === art.id;
                      const pct = uploadProgress[art.id] ?? 0;

                      return (
                        <div
                          id={`admin-release-${art.id}`}
                          key={art.id}
                          className="p-4 rounded-xl bg-slate-50/90 dark:bg-[#050a14]/90 border border-slate-200/80 dark:border-slate-800 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {getPlatformIcon(art)}
                              <span className="text-sm font-semibold">{art.title}</span>
                              <span className="text-[11px] font-mono text-slate-400">
                                ({art.id})
                              </span>
                            </div>

                            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.published}
                                onChange={(e) =>
                                  setAdminDrafts((prev) => ({
                                    ...prev,
                                    [art.id]: { ...draft, published: e.target.checked },
                                  }))
                                }
                                className="accent-cyan-500"
                              />
                              <span>{draft.published ? 'Published' : 'Unpublished (Hidden)'}</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <label className="block space-y-1">
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Version
                              </span>
                              <input
                                type="text"
                                value={draft.version}
                                onChange={(e) =>
                                  setAdminDrafts((prev) => ({
                                    ...prev,
                                    [art.id]: { ...draft, version: e.target.value },
                                  }))
                                }
                                placeholder="2.3.0"
                                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#081020] border border-slate-200 dark:border-slate-800 text-xs font-mono"
                              />
                            </label>

                            {art.id !== 'web-app' ? (
                              <label className="block md:col-span-2 space-y-1">
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Verified HTTPS Download / Store URL
                                </span>
                                <input
                                  type="url"
                                  value={draft.downloadUrl}
                                  onChange={(e) =>
                                    setAdminDrafts((prev) => ({
                                      ...prev,
                                      [art.id]: { ...draft, downloadUrl: e.target.value },
                                    }))
                                  }
                                  placeholder="https://github.com/.../releases/download/..."
                                  className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#081020] border border-slate-200 dark:border-slate-800 text-xs"
                                />
                              </label>
                            ) : (
                              <div className="md:col-span-2 flex items-end">
                                <p className="text-[11px] text-slate-500">
                                  Web App opens the live JARVIS interface directly.
                                </p>
                              </div>
                            )}
                          </div>

                          <label className="block space-y-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Release Notes
                            </span>
                            <textarea
                              rows={2}
                              value={draft.releaseNotes}
                              onChange={(e) =>
                                setAdminDrafts((prev) => ({
                                  ...prev,
                                  [art.id]: { ...draft, releaseNotes: e.target.value },
                                }))
                              }
                              placeholder="Summarize improvements, fixes, or verification notes..."
                              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#081020] border border-slate-200 dark:border-slate-800 text-xs resize-none"
                            />
                          </label>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {canUpload ? (
                                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 text-xs font-medium cursor-pointer">
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>
                                    {isUploading ? `Uploading ${pct}%` : 'Upload / Replace File'}
                                  </span>
                                  <input
                                    type="file"
                                    accept={UPLOAD_ACCEPT_MAP[art.id] || ''}
                                    disabled={isUploading}
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0] || null;
                                      e.target.value = '';
                                      void handleAdminUpload(art.id, f);
                                    }}
                                  />
                                </label>
                              ) : null}

                              {canUpload && art.sourceType === 'local-file' ? (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void handleAdminDeleteUpload(art.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-400/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete Uploaded Build
                                </button>
                              ) : null}
                            </div>

                            <button
                              type="button"
                              disabled={isSaving || isUploading}
                              onClick={() => void handleAdminSave(art.id)}
                              className="px-4 py-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {isSaving ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>

                          {isUploading ? (
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-cyan-500 transition-all duration-150"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </section>
            ) : null}
          </>
        ) : null}
      </div>

      {/* Privacy Policy & Terms Modal */}
      {legalTab ? (
        <div
          className="fixed inset-0 z-50 bg-[#02040a]/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLegalTab(null)}
        >
          <div
            className="jarvis-glass-panel rounded-2xl max-w-2xl w-full max-h-[82vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLegalTab('privacy')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    legalTab === 'privacy'
                      ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => setLegalTab('terms')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    legalTab === 'terms'
                      ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Terms of Service
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLegalTab(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {legalTab === 'privacy' ? (
                <>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    JARVIS Privacy Policy
                  </h3>
                  <p>
                    {OFFICIAL_IDENTITY.APP_NAME} ({OFFICIAL_IDENTITY.CREDIT}) is designed around
                    verified account isolation and strict user consent.
                  </p>
                  <div className="space-y-2">
                    <h4 className="font-semibold text-slate-800 dark:text-slate-100">
                      1. Account &amp; Workspace Data
                    </h4>
                    <p>
                      Conversations, memories, notes, and media history are stored strictly under your
                      authenticated owner profile and are never shared publicly.
                    </p>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-100">
                      2. Microphone &amp; Voice Processing
                    </h4>
                    <p>
                      Wake-word detection runs transiently while the active JARVIS session is open
                      and microphone permission is granted. JARVIS never secretly records, uploads,
                      or stores background microphone audio.
                    </p>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-100">
                      3. Download Center Integrity
                    </h4>
                    <p>
                      Public download requests serve only published files or verified HTTPS links.
                      SHA-256 checksums are displayed for locally hosted installer builds so you can
                      verify file integrity after downloading.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    JARVIS Terms of Service
                  </h3>
                  <p>
                    By downloading or using {OFFICIAL_IDENTITY.APP_NAME}, you agree to these terms
                    issued by publisher {OFFICIAL_IDENTITY.PUBLISHER}.
                  </p>
                  <div className="space-y-2">
                    <h4 className="font-semibold text-slate-800 dark:text-slate-100">
                      1. Official Distribution &amp; Verification
                    </h4>
                    <p>
                      Download JARVIS installers solely from this Official Download Center or
                      verified store/release links published by {OFFICIAL_IDENTITY.PUBLISHER}. Where
                      code-signing certificates are not yet applied, platform warnings are disclosed
                      transparently prior to installation.
                    </p>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-100">
                      2. Responsible Use &amp; Account Security
                    </h4>
                    <p>
                      You are responsible for keeping your authenticated sign-in account secure and
                      for reviewing AI-generated content before relying on it for critical tasks.
                    </p>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-100">
                      3. Service Availability
                    </h4>
                    <p>
                      AI features depend on configured server-side model availability and quota.
                      Release availability on desktop and mobile platforms may change as builds are
                      published, updated, or retired.
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
