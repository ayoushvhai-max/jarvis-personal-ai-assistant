import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bug,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  History,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  createReleaseNote,
  deleteReleaseNote,
  fetchAdminReleaseNotes,
  fetchReleaseNotes,
  updateReleaseNote,
} from '../lib/apiClient';
import { JarvisLogo } from './JarvisLogo';
import {
  CURRENT_APP_VERSION,
  OFFICIAL_IDENTITY,
  isVersionNewer,
  type PlatformChangeEntry,
  type ReleaseNoteInput,
  type ReleaseNotePlatform,
  type ReleaseNoteRecord,
  type ReleaseNotesResponse,
  type ReleasePlatformId,
} from '../types/jarvis';

interface ReleaseNotesViewProps {
  isAuthenticated?: boolean;
  lastSeenVersion?: string;
  onMarkSeen?: (version: string) => void;
  onOpenDownloads?: () => void;
  onReleaseNotesChanged?: (latest: ReleaseNoteRecord | null) => void;
}

const PLATFORM_LABELS: Record<ReleaseNotePlatform, string> = {
  all: 'All Platforms',
  web: 'Web / PWA',
  windows: 'Windows',
  android: 'Android',
  ios: 'iPhone / iPad',
  macos: 'macOS',
};

const ARTIFACT_OPTIONS: Array<{ value: ReleasePlatformId | ''; label: string }> = [
  { value: '', label: 'None (no linked installer)' },
  { value: 'win-exe', label: 'Windows EXE Installer' },
  { value: 'win-msi', label: 'Windows MSI Installer' },
  { value: 'android-apk', label: 'Android APK' },
  { value: 'android-aab', label: 'Android Google Play AAB' },
  { value: 'android-play', label: 'Google Play Store' },
  { value: 'ios-appstore', label: 'Apple App Store' },
  { value: 'macos-installer', label: 'macOS Installer (.dmg)' },
];

function linesToArray(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function arrayToLines(items: string[]): string {
  return items.join('\n');
}

function formatDisplayDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

interface EditorFormState {
  id: string | null;
  version: string;
  title: string;
  releaseDate: string;
  summary: string;
  featuresText: string;
  improvementsText: string;
  bugFixesText: string;
  securityText: string;
  performanceText: string;
  knownIssuesText: string;
  platformChanges: PlatformChangeEntry[];
  isSecurityUpdate: boolean;
  published: boolean;
  downloadUrl: string;
  platformArtifactId: ReleasePlatformId | '';
}

function createEmptyEditor(): EditorFormState {
  return {
    id: null,
    version: '',
    title: '',
    releaseDate: new Date().toISOString().slice(0, 10),
    summary: '',
    featuresText: '',
    improvementsText: '',
    bugFixesText: '',
    securityText: '',
    performanceText: '',
    knownIssuesText: '',
    platformChanges: [],
    isSecurityUpdate: false,
    published: false,
    downloadUrl: '',
    platformArtifactId: '',
  };
}

function recordToEditor(record: ReleaseNoteRecord): EditorFormState {
  return {
    id: record.id,
    version: record.version,
    title: record.title,
    releaseDate: record.releaseDate,
    summary: record.summary,
    featuresText: arrayToLines(record.features),
    improvementsText: arrayToLines(record.improvements),
    bugFixesText: arrayToLines(record.bugFixes),
    securityText: arrayToLines(record.securityUpdates),
    performanceText: arrayToLines(record.performanceImprovements),
    knownIssuesText: arrayToLines(record.knownIssues),
    platformChanges: record.platformChanges.map((p) => ({ ...p })),
    isSecurityUpdate: record.isSecurityUpdate,
    published: record.published,
    downloadUrl: record.downloadUrl,
    platformArtifactId: record.platformArtifactId,
  };
}

function CategoryBlock({
  title,
  items,
  icon,
  accentClass,
}: {
  title: string;
  items: string[];
  icon: React.ReactNode;
  accentClass: string;
}) {
  if (!items || items.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className={`flex items-center gap-2 text-xs font-semibold ${accentClass}`}>
        {icon}
        <span>{title}</span>
      </div>
      <ul className="space-y-1.5 pl-5 list-disc text-xs text-slate-700 dark:text-slate-300 leading-relaxed marker:text-cyan-500/70">
        {items.map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function ReleaseNotesView({
  isAuthenticated = false,
  lastSeenVersion = '',
  onMarkSeen,
  onOpenDownloads,
  onReleaseNotesChanged,
}: ReleaseNotesViewProps) {
  const [data, setData] = useState<ReleaseNotesResponse | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [filterSecurityOnly, setFilterSecurityOnly] = useState(false);

  // Admin editor state (only rendered after server confirms isAdmin)
  const [editor, setEditor] = useState<EditorFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [adminNotice, setAdminNotice] = useState('');
  const [adminError, setAdminError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const publicData = await fetchReleaseNotes();
      let activeData = publicData;
      let adminFlag = false;

      if (isAuthenticated) {
        const adminData = await fetchAdminReleaseNotes();
        if (adminData?.isAdmin) {
          adminFlag = true;
          activeData = adminData;
        }
      }

      setIsAdmin(adminFlag);
      setData(activeData);
      onReleaseNotesChanged?.(activeData.latest);

      if (activeData.releases.length > 0) {
        const firstId = activeData.releases[0].id;
        setExpandedIds((prev) => (Object.keys(prev).length === 0 ? { [firstId]: true } : prev));
      }
      if (activeData.latest?.version) {
        onMarkSeen?.(activeData.latest.version);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load release notes.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, onMarkSeen, onReleaseNotesChanged]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const handleSaveEditor = async (e: FormEvent, publishOverride?: boolean) => {
    e.preventDefault();
    if (!editor) return;
    setSaving(true);
    setAdminError('');
    setAdminNotice('');

    const payload: ReleaseNoteInput = {
      version: editor.version.trim(),
      title: editor.title.trim(),
      releaseDate: editor.releaseDate.trim(),
      summary: editor.summary.trim(),
      features: linesToArray(editor.featuresText),
      improvements: linesToArray(editor.improvementsText),
      bugFixes: linesToArray(editor.bugFixesText),
      securityUpdates: linesToArray(editor.securityText),
      performanceImprovements: linesToArray(editor.performanceText),
      knownIssues: linesToArray(editor.knownIssuesText),
      platformChanges: editor.platformChanges.filter((p) => p.note.trim()),
      isSecurityUpdate: editor.isSecurityUpdate,
      published: publishOverride !== undefined ? publishOverride : editor.published,
      downloadUrl: editor.downloadUrl.trim(),
      platformArtifactId: editor.platformArtifactId,
    };

    try {
      const updated = editor.id
        ? await updateReleaseNote(editor.id, payload)
        : await createReleaseNote(payload);
      setData(updated);
      onReleaseNotesChanged?.(updated.latest);
      setAdminNotice(
        payload.published
          ? `Published release v${payload.version}.`
          : `Saved draft for v${payload.version}.`,
      );
      setEditor(null);
      if (updated.releases.length > 0) {
        setExpandedIds((prev) => ({ ...prev, [updated.releases[0].id]: true }));
      }
      window.setTimeout(() => setAdminNotice(''), 4000);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to save release note.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (record: ReleaseNoteRecord) => {
    setSaving(true);
    setAdminError('');
    setAdminNotice('');
    try {
      const updated = await updateReleaseNote(record.id, { published: !record.published });
      setData(updated);
      onReleaseNotesChanged?.(updated.latest);
      setAdminNotice(
        !record.published
          ? `Published v${record.version} to Release Notes.`
          : `Moved v${record.version} back to unpublished draft.`,
      );
      window.setTimeout(() => setAdminNotice(''), 3500);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to update publish status.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    setAdminError('');
    try {
      const updated = await deleteReleaseNote(id);
      setData(updated);
      onReleaseNotesChanged?.(updated.latest);
      setConfirmDeleteId(null);
      setAdminNotice('Release note entry deleted.');
      window.setTimeout(() => setAdminNotice(''), 3000);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to delete release note.');
    } finally {
      setSaving(false);
    }
  };

  const visibleReleases = (data?.releases || []).filter(
    (r) => !filterSecurityOnly || r.isSecurityUpdate || r.securityUpdates.length > 0,
  );

  return (
    <div className="flex-1 overflow-y-auto p-5 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6 pb-10">
        {/* Hero Header */}
        <section className="jarvis-glass-panel rounded-2xl p-6 md:p-8 relative overflow-hidden">
          <div
            className="pointer-events-none absolute -top-20 -right-20 w-64 h-64 rounded-full bg-cyan-500/12 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2.5">
                <JarvisLogo size={24} />
                <span className="text-xs font-semibold tracking-[0.14em] uppercase text-cyan-700 dark:text-cyan-300">
                  Official Changelog
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Release Notes &amp; What&apos;s New
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                Verified release history for {OFFICIAL_IDENTITY.APP_NAME}, maintained by{' '}
                {data?.publisher || OFFICIAL_IDENTITY.PUBLISHER}. Only real, implemented updates
                and confirmed download links are published here.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    setAdminError('');
                    setEditor(createEmptyEditor());
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Release Note
                </button>
              ) : null}
              {onOpenDownloads ? (
                <button
                  type="button"
                  onClick={onOpenDownloads}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/18 text-cyan-800 dark:text-cyan-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Center
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void loadNotes()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-white/[0.05] text-xs font-medium cursor-pointer"
                aria-label="Refresh release notes"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </section>

        {error ? (
          <div className="p-4 rounded-xl border border-rose-400/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        ) : null}

        {adminNotice ? (
          <div className="p-3.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
            {adminNotice}
          </div>
        ) : null}

        {adminError ? (
          <div className="p-3.5 rounded-xl border border-rose-400/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            {adminError}
          </div>
        ) : null}

        {/* Owner-Only Editor Form */}
        {isAdmin && editor ? (
          <form
            onSubmit={(e) => void handleSaveEditor(e)}
            className="jarvis-glass-panel rounded-2xl p-6 space-y-5 border border-cyan-500/40"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
              <h2 className="text-base font-semibold">
                {editor.id ? `Edit Release v${editor.version}` : 'Create Release Note / Draft'}
              </h2>
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-white/[0.06] cursor-pointer"
                aria-label="Close editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Version *
                </span>
                <input
                  type="text"
                  required
                  value={editor.version}
                  onChange={(e) => setEditor({ ...editor, version: e.target.value })}
                  placeholder="2.4.0"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs font-mono"
                />
              </label>

              <label className="block space-y-1 md:col-span-2">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Release Title *
                </span>
                <input
                  type="text"
                  required
                  value={editor.title}
                  onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                  placeholder="JARVIS 2.4.0 — Feature & Reliability Update"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Release Date *
                </span>
                <input
                  type="date"
                  required
                  value={editor.releaseDate}
                  onChange={(e) => setEditor({ ...editor, releaseDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs"
                />
              </label>

              <label className="block space-y-1 md:col-span-2">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Verified HTTPS Download URL (Optional)
                </span>
                <input
                  type="url"
                  value={editor.downloadUrl}
                  onChange={(e) => setEditor({ ...editor, downloadUrl: e.target.value })}
                  placeholder="https://github.com/.../releases/download/..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs"
                />
              </label>

              <label className="block space-y-1 md:col-span-2">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Linked Download Center Platform (Optional)
                </span>
                <select
                  value={editor.platformArtifactId}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      platformArtifactId: e.target.value as ReleasePlatformId | '',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs"
                >
                  {ARTIFACT_OPTIONS.map((opt) => (
                    <option key={opt.value || 'none'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editor.isSecurityUpdate}
                    onChange={(e) =>
                      setEditor({ ...editor, isSecurityUpdate: e.target.checked })
                    }
                    className="accent-cyan-500"
                  />
                  <span>Mark as Security Update</span>
                </label>
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Summary
              </span>
              <textarea
                rows={2}
                value={editor.summary}
                onChange={(e) => setEditor({ ...editor, summary: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs resize-none"
              />
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                ['featuresText', 'New Features (one per line)'],
                ['improvementsText', 'Improvements (one per line)'],
                ['bugFixesText', 'Bug Fixes (one per line)'],
                ['securityText', 'Security Updates (one per line)'],
                ['performanceText', 'Performance Improvements (one per line)'],
                ['knownIssuesText', 'Known Issues (one per line)'],
              ].map(([field, label]) => (
                <label key={field} className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {label}
                  </span>
                  <textarea
                    rows={3}
                    value={editor[field as keyof EditorFormState] as string}
                    onChange={(e) => setEditor({ ...editor, [field]: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </label>
              ))}
            </div>

            {/* Platform-Specific Changes */}
            <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Platform-Specific Changes</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditor({
                      ...editor,
                      platformChanges: [
                        ...editor.platformChanges,
                        { platform: 'windows', note: '' },
                      ],
                    })
                  }
                  className="text-xs font-medium text-cyan-700 dark:text-cyan-400 hover:underline cursor-pointer"
                >
                  + Add Platform Note
                </button>
              </div>
              {editor.platformChanges.map((entry, idx) => (
                <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <select
                    value={entry.platform}
                    onChange={(e) => {
                      const next = [...editor.platformChanges];
                      next[idx] = {
                        ...entry,
                        platform: e.target.value as ReleaseNotePlatform,
                      };
                      setEditor({ ...editor, platformChanges: next });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    {Object.entries(PLATFORM_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={entry.note}
                    onChange={(e) => {
                      const next = [...editor.platformChanges];
                      next[idx] = { ...entry, note: e.target.value };
                      setEditor({ ...editor, platformChanges: next });
                    }}
                    placeholder="Describe change for this platform..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#050a14] border border-slate-200 dark:border-slate-800 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditor({
                        ...editor,
                        platformChanges: editor.platformChanges.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                    aria-label="Remove platform note"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                disabled={saving}
                onClick={(e) => void handleSaveEditor(e, false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-white/[0.05] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => void handleSaveEditor(e, true)}
                className="px-4 py-2 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Publish Release'}
              </button>
            </div>
          </form>
        ) : null}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
            <History className="w-4 h-4 text-cyan-500" />
            <span className="tabular-nums">
              {visibleReleases.length} release{visibleReleases.length === 1 ? '' : 's'} shown
            </span>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={filterSecurityOnly}
              onChange={(e) => setFilterSecurityOnly(e.target.checked)}
              className="accent-cyan-500"
            />
            <span>Security updates only</span>
          </label>
        </div>

        {/* Elegant Glassmorphism Timeline */}
        {loading && !data ? (
          <div className="space-y-4">
            <div className="jarvis-glass-panel rounded-2xl h-44 animate-pulse" aria-hidden="true" />
            <div className="jarvis-glass-panel rounded-2xl h-28 animate-pulse" aria-hidden="true" />
          </div>
        ) : visibleReleases.length === 0 ? (
          <div className="jarvis-glass-panel rounded-2xl p-8 text-center text-sm text-slate-500">
            No release notes match the current filter.
          </div>
        ) : (
          <div className="relative pl-6 md:pl-8 space-y-5">
            <div
              className="absolute left-[9px] md:left-[11px] top-3 bottom-3 w-px bg-gradient-to-b from-cyan-400/70 via-cyan-500/25 to-transparent"
              aria-hidden="true"
            />

            {visibleReleases.map((rel, index) => {
              const isLatestPublished = data?.latest?.id === rel.id;
              const runningVersion = data?.currentAppVersion || CURRENT_APP_VERSION;
              const isNewerThanRunning = isVersionNewer(rel.version, runningVersion);
              const isCurrentRunning = rel.version === runningVersion;
              const isUnseen = Boolean(
                isLatestPublished &&
                  isNewerThanRunning &&
                  lastSeenVersion !== rel.version,
              );
              const isExpanded = Boolean(expandedIds[rel.id] ?? index === 0);

              return (
                <article key={rel.id} className="relative">
                  <span
                    className={`absolute -left-6 md:-left-8 top-6 w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      isLatestPublished
                        ? 'bg-[#04070d] border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.55)]'
                        : 'bg-white dark:bg-[#080e1a] border-slate-300 dark:border-slate-700'
                    }`}
                    aria-hidden="true"
                  >
                    {isLatestPublished ? (
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    ) : null}
                  </span>

                  <div
                    className={`jarvis-glass-panel rounded-2xl overflow-hidden transition-colors ${
                      isLatestPublished ? 'ring-1 ring-cyan-400/40' : ''
                    }`}
                  >
                    <div className="p-5 md:p-6 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                            <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                              v{rel.version}
                            </span>
                            {isLatestPublished ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                {isUnseen
                                  ? 'New Update'
                                  : isCurrentRunning
                                    ? 'Current Release'
                                    : 'Latest Release'}
                              </span>
                            ) : null}
                            {rel.isSecurityUpdate ? (
                              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                                <Shield className="w-3 h-3" />
                                Security Update
                              </span>
                            ) : null}
                            {!rel.published ? (
                              <span className="text-slate-500 dark:text-slate-400">
                                Unpublished Draft
                              </span>
                            ) : null}
                          </div>

                          <h2 className="text-base md:text-lg font-semibold text-slate-900 dark:text-white">
                            {rel.title}
                          </h2>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="w-3.5 h-3.5" />
                              {formatDisplayDate(rel.releaseDate)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{rel.author}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {rel.hasRealUpdateUrl ? (
                            <a
                              href={rel.resolvedDownloadUrl}
                              target={rel.resolvedDownloadUrl.startsWith('http') ? '_blank' : undefined}
                              rel={rel.resolvedDownloadUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold transition-colors whitespace-nowrap"
                            >
                              {rel.resolvedDownloadUrl.startsWith('http') ? (
                                <ExternalLink className="w-3.5 h-3.5" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              {rel.resolvedDownloadLabel || 'Update Now'}
                            </a>
                          ) : null}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds((prev) => ({ ...prev, [rel.id]: !isExpanded }))
                            }
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-white/[0.05] text-xs font-medium cursor-pointer"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                Collapse
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                Details
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {rel.summary ? (
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {rel.summary}
                        </p>
                      ) : null}

                      {isExpanded ? (
                        <div className="pt-4 mt-3 border-t border-slate-200/70 dark:border-slate-800/75 space-y-5">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <CategoryBlock
                              title="New Features"
                              items={rel.features}
                              icon={<Sparkles className="w-3.5 h-3.5" />}
                              accentClass="text-cyan-700 dark:text-cyan-300"
                            />
                            <CategoryBlock
                              title="Improvements"
                              items={rel.improvements}
                              icon={<Wrench className="w-3.5 h-3.5" />}
                              accentClass="text-sky-700 dark:text-sky-300"
                            />
                            <CategoryBlock
                              title="Bug Fixes"
                              items={rel.bugFixes}
                              icon={<Bug className="w-3.5 h-3.5" />}
                              accentClass="text-emerald-700 dark:text-emerald-300"
                            />
                            <CategoryBlock
                              title="Security Updates"
                              items={rel.securityUpdates}
                              icon={<Shield className="w-3.5 h-3.5" />}
                              accentClass="text-amber-700 dark:text-amber-300"
                            />
                            <CategoryBlock
                              title="Performance Improvements"
                              items={rel.performanceImprovements}
                              icon={<Zap className="w-3.5 h-3.5" />}
                              accentClass="text-indigo-700 dark:text-indigo-300"
                            />
                            <CategoryBlock
                              title="Known Issues"
                              items={rel.knownIssues}
                              icon={<AlertTriangle className="w-3.5 h-3.5" />}
                              accentClass="text-rose-700 dark:text-rose-300"
                            />
                          </div>

                          {rel.platformChanges.length > 0 ? (
                            <div className="space-y-2 pt-3 border-t border-slate-200/60 dark:border-slate-800/70">
                              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                Platform-Specific Changes
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {rel.platformChanges.map((pc, idx) => (
                                  <div
                                    key={idx}
                                    className="p-3 rounded-xl bg-slate-100/80 dark:bg-[#050a14]/85 border border-slate-200/70 dark:border-slate-800/80 text-xs"
                                  >
                                    <span className="font-semibold text-cyan-700 dark:text-cyan-300 block mb-0.5">
                                      {PLATFORM_LABELS[pc.platform] || pc.platform}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300 leading-relaxed">
                                      {pc.note}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          {isAdmin ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/60 dark:border-slate-800/70">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdminError('');
                                    setEditor(recordToEditor(rel));
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleTogglePublish(rel)}
                                  className="px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {rel.published ? 'Unpublish' : 'Publish Now'}
                                </button>
                              </div>

                              {confirmDeleteId === rel.id ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] text-rose-500">Delete permanently?</span>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => void handleDelete(rel.id)}
                                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(rel.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete
                                </button>
                              )}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
