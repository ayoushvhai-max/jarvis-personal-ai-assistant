import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  INTERNAL_BUILD_VERSION,
  PUBLISHER_NAME,
  getReleaseManifest,
  isValidOfficialDownloadUrl,
  type ReleasePlatformId,
} from './releases.ts';

const CONFIG_DIR = path.resolve(process.cwd(), 'storage');
const NOTES_FILE = path.resolve(CONFIG_DIR, 'release-notes.json');
const NOTES_BACKUP_FILE = path.resolve(CONFIG_DIR, 'release-notes.bak.json');

export type ReleaseNotePlatform = 'all' | 'web' | 'windows' | 'android' | 'ios' | 'macos';

export interface PlatformChangeEntry {
  platform: ReleaseNotePlatform;
  note: string;
}

export interface ReleaseNoteRecord {
  id: string;
  version: string;
  title: string;
  releaseDate: string;
  summary: string;
  features: string[];
  improvements: string[];
  bugFixes: string[];
  securityUpdates: string[];
  performanceImprovements: string[];
  knownIssues: string[];
  platformChanges: PlatformChangeEntry[];
  isSecurityUpdate: boolean;
  published: boolean;
  downloadUrl: string;
  platformArtifactId: ReleasePlatformId | '';
  author: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string;
}

export interface ReleaseNoteInput {
  version: string;
  title: string;
  releaseDate: string;
  summary?: string;
  features?: string[];
  improvements?: string[];
  bugFixes?: string[];
  securityUpdates?: string[];
  performanceImprovements?: string[];
  knownIssues?: string[];
  platformChanges?: PlatformChangeEntry[];
  isSecurityUpdate?: boolean;
  published?: boolean;
  downloadUrl?: string;
  platformArtifactId?: ReleasePlatformId | '';
}

export interface ResolvedReleaseNote extends ReleaseNoteRecord {
  hasRealUpdateUrl: boolean;
  resolvedDownloadUrl: string;
  resolvedDownloadLabel: string;
}

export interface ReleaseNotesPayload {
  publisher: string;
  currentAppVersion: string;
  hasNewerRelease: boolean;
  latest: ResolvedReleaseNote | null;
  releases: ResolvedReleaseNote[];
}

const VALID_PLATFORMS = new Set<ReleaseNotePlatform>([
  'all',
  'web',
  'windows',
  'android',
  'ios',
  'macos',
]);

const VALID_ARTIFACT_IDS = new Set<string>([
  '',
  'win-exe',
  'win-msi',
  'android-apk',
  'android-aab',
  'android-play',
  'ios-appstore',
  'macos-installer',
  'web-app',
]);

// Verified initial release seeded solely from actual implemented & tested JARVIS functionality
const INITIAL_RELEASES: ReleaseNoteRecord[] = [
  {
    id: 'jarvis-2-3-0-initial',
    version: '2.3.0',
    title: 'JARVIS 2.3.0 — Official Download Center & Security Upgrade',
    releaseDate: '2026-12-21',
    summary:
      'Production-hardened release introducing the Official Download Center across 8 platform targets, full HTTP/CORS/upload security controls, progressive Web App installation, and persistent Release Notes management.',
    features: [
      'Official Download Center accessible from the sidebar, user profile menu, Settings, and public landing page.',
      'Dedicated platform sections for Windows (.exe & .msi), Android (.apk, .aab & Google Play), iPhone/iPad (App Store), macOS (.dmg), and instant Web App (PWA).',
      'Owner-only Release Notes & Update System with timeline history, What’s New popup, update indicators, and draft publishing controls.',
      'Streaming AI chat with bilingual English, Bangla (বাংলা), and Banglish support, file/PDF/image analysis, and grounded web search citations.',
      'Two-way voice assistant with wake-word arming, Studio Audio fallback, male neural/local voice playback, and instant interrupt.',
      'Image Studio, Video Studio (with image-to-video motion), persistent Memory Vault, and synced Notes & Reminders.',
    ],
    improvements: [
      'Redesigned Deep Obsidian & Electric Cyan glassmorphism interface with responsive desktop and mobile navigation.',
      'Automatic device platform detection highlighting the recommended release option in Download Center.',
      'Interactive sidebar user profile popover linking directly to Download JARVIS, Settings, About, and Sign Out.',
      'Configured GitHub Actions release pipeline (.github/workflows/release-builds.yml) targeting .exe, .msi, .apk, .aab, .dmg, and iOS Xcode workspace with SHA-256 checksums.',
    ],
    bugFixes: [
      'Flushed trailing SSE stream chunks so final tokens are never dropped at the end of streamed responses.',
      'Improved Bengali/English mixed-language TTS voice selection and wake-word restart backoff.',
      'Added safe URI decoding for release upload headers to prevent 500 errors on malformed percent-encoding.',
      'Made conversation delete controls accessible on touch devices without requiring hover.',
    ],
    securityUpdates: [
      'Added Content Security Policy, X-Content-Type-Options: nosniff, Referrer-Policy, Permissions-Policy, and HTTPS HSTS headers.',
      'Implemented strict same-origin / allowlisted CORS policy and scoped IP rate limiting across API, AI, voice, upload, and download routes.',
      'Enforced server-side owner verification for all release management and upload endpoints.',
      'Added binary magic-byte header validation for installer uploads (rejecting disguised HTML, scripts, and plain text) alongside SHA-256 checksums and atomic config backups.',
      'Restricted rendered chat citation links strictly to http:// and https:// URLs and sanitized Content-Disposition download filenames.',
      'Verified dependency tree with bun audit (532 packages checked, 0 vulnerabilities found).',
    ],
    performanceImprovements: [
      'Defaulted fast streaming responses to low-latency Flash-Lite with requestAnimationFrame delta batching.',
      'Added sentence-by-sentence progressive TTS synthesis so JARVIS speaks before the full reply finishes.',
      'Added adaptive device performance modes (Auto, Low-End, Balanced, High-Performance) and lazy-loaded workspace tabs.',
      'Cached verified Google authentication certificates in memory with a 10-second upstream fetch timeout.',
    ],
    knownIssues: [
      'Native desktop and mobile binaries (.exe, .msi, .apk, .aab, .dmg, .ipa) cannot be compiled on the Linux web container and require running .github/workflows/release-builds.yml with platform signing keys.',
      'Automated antivirus scanning (e.g., ClamAV) is not installed on this container runtime; enable scanning in your CI or storage bucket before publishing public installers.',
    ],
    platformChanges: [
      { platform: 'web', note: 'Live immediately with HTTPS, PWA manifest/service worker, and standalone install support.' },
      { platform: 'windows', note: 'Tauri NSIS (.exe) and WiX (.msi) targets configured with desktop CSP in src-tauri/tauri.conf.json.' },
      { platform: 'android', note: 'Capacitor Android .apk and Google Play .aab Gradle release targets configured in CI.' },
      { platform: 'macos', note: 'Tauri macOS .dmg build job configured for macos-latest runners.' },
      { platform: 'ios', note: 'Capacitor iOS Xcode export configured; install immediately on iPhone/iPad via Safari Share -> Add to Home Screen.' },
    ],
    isSecurityUpdate: true,
    published: true,
    downloadUrl: '',
    platformArtifactId: '',
    author: PUBLISHER_NAME,
    createdAt: '2026-12-21T18:20:00.000Z',
    updatedAt: '2026-12-21T18:28:00.000Z',
    publishedAt: '2026-12-21T18:28:00.000Z',
  },
];

function sanitizeStringList(raw: unknown, maxItems = 25, maxLen = 400): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((s) => s.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizePlatformChanges(raw: unknown): PlatformChangeEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: PlatformChangeEntry[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const platform =
      typeof obj.platform === 'string' && VALID_PLATFORMS.has(obj.platform as ReleaseNotePlatform)
        ? (obj.platform as ReleaseNotePlatform)
        : 'all';
    const note = typeof obj.note === 'string' ? obj.note.trim().slice(0, 400) : '';
    if (note) {
      out.push({ platform, note });
    }
  }
  return out;
}

function isValidIsoDate(raw: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw.trim());
}

function sanitizeId(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-').slice(0, 80);
}

function readNotesStore(): ReleaseNoteRecord[] {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  if (!fs.existsSync(NOTES_FILE)) {
    writeNotesStore(INITIAL_RELEASES);
    return INITIAL_RELEASES;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(NOTES_FILE, 'utf8'));
    if (!Array.isArray(parsed)) return INITIAL_RELEASES;
    return parsed.filter(
      (item): item is ReleaseNoteRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.version === 'string' &&
        typeof item.title === 'string',
    );
  } catch {
    return INITIAL_RELEASES;
  }
}

function writeNotesStore(records: ReleaseNoteRecord[]): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  if (fs.existsSync(NOTES_FILE)) {
    try {
      fs.copyFileSync(NOTES_FILE, NOTES_BACKUP_FILE);
    } catch {
      // Non-fatal backup error
    }
  }
  const tmpFile = path.resolve(CONFIG_DIR, `.release-notes-${crypto.randomBytes(6).toString('hex')}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, NOTES_FILE);
}

function compareVersionsDesc(a: ReleaseNoteRecord, b: ReleaseNoteRecord): number {
  const dateDiff = (b.releaseDate || '').localeCompare(a.releaseDate || '');
  if (dateDiff !== 0) return dateDiff;

  const pa = a.version.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.version.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }

  return (b.publishedAt || b.updatedAt || '').localeCompare(a.publishedAt || a.updatedAt || '');
}

function isVersionNewer(candidate: string, current: string): boolean {
  const c = candidate.split('.').map((n) => parseInt(n, 10) || 0);
  const b = current.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(c.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (c[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

function enrichNoteWithRealUpdate(note: ReleaseNoteRecord): ResolvedReleaseNote {
  let resolvedDownloadUrl = '';
  let resolvedDownloadLabel = '';

  // 1) Check direct verified HTTPS URL attached to the release note
  if (note.downloadUrl && isValidOfficialDownloadUrl(note.downloadUrl)) {
    resolvedDownloadUrl = note.downloadUrl;
    resolvedDownloadLabel = `Update to v${note.version}`;
  } else if (note.platformArtifactId && note.platformArtifactId !== 'web-app') {
    // 2) Check linked Download Center artifact — only expose if truly live & published
    const manifest = getReleaseManifest(false);
    const artifact = manifest.artifacts.find((a) => a.id === note.platformArtifactId);
    if (artifact && artifact.available && artifact.downloadUrl) {
      resolvedDownloadUrl = artifact.downloadUrl;
      resolvedDownloadLabel = artifact.actionLabel || `Download v${note.version}`;
    }
  }

  return {
    ...note,
    hasRealUpdateUrl: Boolean(resolvedDownloadUrl),
    resolvedDownloadUrl,
    resolvedDownloadLabel,
  };
}

export function getReleaseNotes(includeDrafts = false): ReleaseNotesPayload {
  const all = readNotesStore();
  const filtered = includeDrafts ? all : all.filter((r) => r.published);
  const sorted = [...filtered].sort(compareVersionsDesc).map(enrichNoteWithRealUpdate);
  const latestPublished = sorted.find((r) => r.published) || null;

  const hasNewerRelease = Boolean(
    latestPublished && isVersionNewer(latestPublished.version, INTERNAL_BUILD_VERSION),
  );

  return {
    publisher: PUBLISHER_NAME,
    currentAppVersion: INTERNAL_BUILD_VERSION,
    hasNewerRelease,
    latest: latestPublished,
    releases: sorted,
  };
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '').slice(0, 32);
}

function validateNoteInput(raw: Record<string, unknown>, isCreate: boolean): ReleaseNoteInput {
  const version = typeof raw.version === 'string' ? normalizeVersion(raw.version) : '';
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '';
  const releaseDate = typeof raw.releaseDate === 'string' ? raw.releaseDate.trim() : '';

  if (isCreate && (!version || !/^[0-9][a-zA-Z0-9._-]{0,31}$/.test(version))) {
    throw new Error('Version must start with a digit (for example, 2.3.1).');
  }
  if (isCreate && !title) {
    throw new Error('Release title is required.');
  }
  if (isCreate && !isValidIsoDate(releaseDate)) {
    throw new Error('Release date must use YYYY-MM-DD format.');
  }

  const downloadUrl = typeof raw.downloadUrl === 'string' ? raw.downloadUrl.trim() : undefined;
  if (downloadUrl && !isValidOfficialDownloadUrl(downloadUrl)) {
    throw new Error('Download URL must be a valid public HTTPS link.');
  }

  const platformArtifactIdRaw =
    typeof raw.platformArtifactId === 'string' ? raw.platformArtifactId.trim() : '';
  if (!VALID_ARTIFACT_IDS.has(platformArtifactIdRaw)) {
    throw new Error('Invalid platform artifact target.');
  }

  return {
    version,
    title,
    releaseDate: releaseDate && isValidIsoDate(releaseDate) ? releaseDate : new Date().toISOString().slice(0, 10),
    summary: typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 800) : undefined,
    features: raw.features !== undefined ? sanitizeStringList(raw.features) : undefined,
    improvements: raw.improvements !== undefined ? sanitizeStringList(raw.improvements) : undefined,
    bugFixes: raw.bugFixes !== undefined ? sanitizeStringList(raw.bugFixes) : undefined,
    securityUpdates: raw.securityUpdates !== undefined ? sanitizeStringList(raw.securityUpdates) : undefined,
    performanceImprovements:
      raw.performanceImprovements !== undefined
        ? sanitizeStringList(raw.performanceImprovements)
        : undefined,
    knownIssues: raw.knownIssues !== undefined ? sanitizeStringList(raw.knownIssues) : undefined,
    platformChanges:
      raw.platformChanges !== undefined ? sanitizePlatformChanges(raw.platformChanges) : undefined,
    isSecurityUpdate: typeof raw.isSecurityUpdate === 'boolean' ? raw.isSecurityUpdate : undefined,
    published: typeof raw.published === 'boolean' ? raw.published : undefined,
    downloadUrl,
    platformArtifactId: platformArtifactIdRaw as ReleasePlatformId | '',
  };
}

export function createReleaseNoteRecord(raw: Record<string, unknown>): ReleaseNotesPayload {
  const input = validateNoteInput(raw, true);
  const now = new Date().toISOString();
  const baseId = sanitizeId(`jarvis-${input.version}-${Date.now().toString(36)}`);
  const isPublished = Boolean(input.published);

  const record: ReleaseNoteRecord = {
    id: baseId,
    version: input.version,
    title: input.title,
    releaseDate: input.releaseDate,
    summary: input.summary || '',
    features: input.features || [],
    improvements: input.improvements || [],
    bugFixes: input.bugFixes || [],
    securityUpdates: input.securityUpdates || [],
    performanceImprovements: input.performanceImprovements || [],
    knownIssues: input.knownIssues || [],
    platformChanges: input.platformChanges || [],
    isSecurityUpdate: Boolean(input.isSecurityUpdate),
    published: isPublished,
    downloadUrl: input.downloadUrl || '',
    platformArtifactId: input.platformArtifactId || '',
    author: PUBLISHER_NAME,
    createdAt: now,
    updatedAt: now,
    publishedAt: isPublished ? now : '',
  };

  const existing = readNotesStore();
  if (existing.some((r) => normalizeVersion(r.version) === input.version)) {
    throw new Error(`A release note for version ${input.version} already exists. Edit the existing entry instead.`);
  }
  existing.push(record);
  writeNotesStore(existing);
  return getReleaseNotes(true);
}

export function updateReleaseNoteRecord(id: string, raw: Record<string, unknown>): ReleaseNotesPayload {
  const all = readNotesStore();
  const idx = all.findIndex((item) => item.id === id);
  if (idx < 0) {
    throw new Error('Release note entry not found.');
  }

  const prev = all[idx];
  const input = validateNoteInput(
    {
      ...prev,
      ...raw,
    },
    true,
  );
  if (
    all.some(
      (item, i) => i !== idx && normalizeVersion(item.version) === (input.version || prev.version),
    )
  ) {
    throw new Error(`Another release note already uses version ${input.version}.`);
  }
  const now = new Date().toISOString();
  const nextPublished = input.published !== undefined ? input.published : prev.published;

  all[idx] = {
    ...prev,
    version: input.version || prev.version,
    title: input.title || prev.title,
    releaseDate: input.releaseDate || prev.releaseDate,
    summary: input.summary !== undefined ? input.summary : prev.summary,
    features: input.features !== undefined ? input.features : prev.features,
    improvements: input.improvements !== undefined ? input.improvements : prev.improvements,
    bugFixes: input.bugFixes !== undefined ? input.bugFixes : prev.bugFixes,
    securityUpdates: input.securityUpdates !== undefined ? input.securityUpdates : prev.securityUpdates,
    performanceImprovements:
      input.performanceImprovements !== undefined
        ? input.performanceImprovements
        : prev.performanceImprovements,
    knownIssues: input.knownIssues !== undefined ? input.knownIssues : prev.knownIssues,
    platformChanges: input.platformChanges !== undefined ? input.platformChanges : prev.platformChanges,
    isSecurityUpdate:
      input.isSecurityUpdate !== undefined ? input.isSecurityUpdate : prev.isSecurityUpdate,
    published: nextPublished,
    downloadUrl: input.downloadUrl !== undefined ? input.downloadUrl : prev.downloadUrl,
    platformArtifactId:
      raw.platformArtifactId !== undefined
        ? input.platformArtifactId || ''
        : prev.platformArtifactId,
    updatedAt: now,
    publishedAt: nextPublished ? prev.publishedAt || now : '',
  };

  writeNotesStore(all);
  return getReleaseNotes(true);
}

export function deleteReleaseNoteRecord(id: string): ReleaseNotesPayload {
  const all = readNotesStore();
  const next = all.filter((item) => item.id !== id);
  if (next.length === all.length) {
    throw new Error('Release note entry not found.');
  }
  writeNotesStore(next);
  return getReleaseNotes(true);
}

/**
 * Automatically appends or updates release history when a real build is published
 * through the Download Center upload or admin release configuration flow.
 */
export function recordAutomatedReleasePublish(params: {
  artifactId: ReleasePlatformId;
  version: string;
  releaseNotes?: string;
  downloadUrl?: string;
}): void {
  const version = normalizeVersion(params.version);
  if (!version || !/^[0-9][a-zA-Z0-9._-]{0,31}$/.test(version)) return;

  const platformMap: Record<ReleasePlatformId, ReleaseNotePlatform> = {
    'win-exe': 'windows',
    'win-msi': 'windows',
    'android-apk': 'android',
    'android-aab': 'android',
    'android-play': 'android',
    'ios-appstore': 'ios',
    'macos-installer': 'macos',
    'web-app': 'web',
  };
  const platform = platformMap[params.artifactId] || 'all';
  const noteText = (params.releaseNotes || '').trim().slice(0, 400);
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const all = readNotesStore();
  const existingIdx = all.findIndex((r) => normalizeVersion(r.version) === version);
  const changeLine = noteText || `Published verified ${params.artifactId} release build.`;

  if (existingIdx >= 0) {
    const existing = all[existingIdx];
    const hasEntry = existing.platformChanges.some(
      (c) => c.platform === platform && c.note === changeLine,
    );
    all[existingIdx] = {
      ...existing,
      published: true,
      updatedAt: now,
      publishedAt: existing.publishedAt || now,
      platformArtifactId: existing.platformArtifactId || params.artifactId,
      downloadUrl:
        existing.downloadUrl ||
        (params.downloadUrl && isValidOfficialDownloadUrl(params.downloadUrl)
          ? params.downloadUrl
          : ''),
      platformChanges: hasEntry
        ? existing.platformChanges
        : [...existing.platformChanges, { platform, note: changeLine }].slice(0, 12),
    };
  } else {
    all.push({
      id: sanitizeId(`jarvis-${version}-auto-${Date.now().toString(36)}`),
      version,
      title: `JARVIS ${version} — Official Release`,
      releaseDate: today,
      summary: noteText || `New verified build published for ${params.artifactId}.`,
      features: [],
      improvements: noteText ? [noteText] : [],
      bugFixes: [],
      securityUpdates: [],
      performanceImprovements: [],
      knownIssues: [],
      platformChanges: [{ platform, note: changeLine }],
      isSecurityUpdate: false,
      published: true,
      downloadUrl:
        params.downloadUrl && isValidOfficialDownloadUrl(params.downloadUrl)
          ? params.downloadUrl
          : '',
      platformArtifactId: params.artifactId,
      author: PUBLISHER_NAME,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
    });
  }

  writeNotesStore(all);
}
