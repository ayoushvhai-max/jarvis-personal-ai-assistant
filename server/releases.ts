import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const PUBLISHER_NAME = 'Ayoush Hasan Ratul';
export const CREATOR_CREDIT = 'Invented and Created by Ayoush Hasan Ratul';

const DEFAULT_ADMIN_EMAIL = 'ratulhasan50111@gmail.com';
export const INTERNAL_BUILD_VERSION = '2.3.0';
const RELEASES_DIR = path.resolve(process.cwd(), 'releases');
const CONFIG_DIR = path.resolve(process.cwd(), 'storage');
const CONFIG_FILE = path.resolve(CONFIG_DIR, 'release-config.json');
const LEGACY_CONFIG_FILE = path.resolve(CONFIG_DIR, 'release-urls.json');

export const ALLOWED_UPLOAD_EXTENSIONS: Record<string, string[]> = {
  'win-exe': ['.exe', '.zip'],
  'win-msi': ['.msi'],
  'android-apk': ['.apk'],
  'android-aab': ['.aab'],
  'macos-installer': ['.dmg', '.pkg', '.zip'],
};

export const UPLOADABLE_ARTIFACT_IDS = new Set(Object.keys(ALLOWED_UPLOAD_EXTENSIONS));
export const MAX_UPLOAD_BYTES = 210 * 1024 * 1024; // 210 MB hard cap

export type ReleasePlatformId =
  | 'win-exe'
  | 'win-msi'
  | 'android-apk'
  | 'android-aab'
  | 'android-play'
  | 'ios-appstore'
  | 'macos-installer'
  | 'web-app';

export interface ReleaseAdminOverride {
  downloadUrl?: string;
  version?: string;
  releaseNotes?: string;
  published?: boolean;
  uploadedFilename?: string;
  uploadedSizeBytes?: number;
  uploadedSha256?: string;
  updatedAt?: string;
}

export interface ReleaseArtifactInfo {
  id: ReleasePlatformId;
  platformGroup: 'windows' | 'android' | 'ios' | 'macos' | 'web';
  title: string;
  actionLabel: string;
  filename: string;
  formatLabel: string;
  version: string;
  releaseNotes: string;
  published: boolean;
  available: boolean;
  sourceType: 'local-file' | 'external-url' | 'web-app' | 'unavailable';
  sizeBytes: number;
  sha256: string;
  downloadUrl: string;
  compatibility: string;
  systemRequirements: string[];
  signingStatus: 'unsigned-template' | 'unverified-external' | 'store-listing' | 'web-live';
  signingNote: string;
  installSteps: string[];
  buildNote: string;
  updatedAt: string;
  isStoreLink: boolean;
}

export interface ReleaseManifestPayload {
  appName: string;
  appVersion: string;
  publisher: string;
  creatorCredit: string;
  releaseDate: string;
  artifacts: ReleaseArtifactInfo[];
  configuredUrls: Record<string, string>;
  adminOverrides?: Record<string, ReleaseAdminOverride>;
  signingRequirementsNote: string;
}

export function getAuthorizedAdminEmail(): string {
  return (process.env.JARVIS_ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL).toLowerCase();
}

export function isAuthorizedReleaseAdmin(email?: string, emailVerified?: boolean): boolean {
  if (!email || !emailVerified) return false;
  return email.trim().toLowerCase() === getAuthorizedAdminEmail();
}

function getEnvDownloadUrl(artifactId: string): string {
  switch (artifactId) {
    case 'win-exe':
      return process.env.JARVIS_WIN_EXE_URL?.trim() || '';
    case 'win-msi':
      return process.env.JARVIS_WIN_MSI_URL?.trim() || '';
    case 'android-apk':
      return process.env.JARVIS_ANDROID_APK_URL?.trim() || '';
    case 'android-aab':
      return process.env.JARVIS_ANDROID_AAB_URL?.trim() || '';
    case 'android-play':
      return process.env.JARVIS_ANDROID_PLAY_URL?.trim() || '';
    case 'ios-appstore':
      return process.env.JARVIS_IOS_URL?.trim() || '';
    case 'macos-installer':
      return process.env.JARVIS_MACOS_URL?.trim() || '';
    default:
      return '';
  }
}

export function validateInstallerSignature(filename: string, firstBytes: Buffer): { valid: boolean; reason?: string } {
  const ext = path.extname(filename).toLowerCase();
  if (firstBytes.length < 4) {
    return { valid: false, reason: 'Uploaded file is too small to be a valid installer package.' };
  }

  // Reject obvious HTML/script payloads disguised as binaries
  const headText = firstBytes.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    headText.startsWith('<?php') ||
    headText.startsWith('#!/')
  ) {
    return { valid: false, reason: 'Uploaded file appears to be text/script rather than a compiled installer.' };
  }

  if (ext === '.exe') {
    if (firstBytes[0] !== 0x4d || firstBytes[1] !== 0x5a) {
      return { valid: false, reason: 'Invalid Windows EXE header (expected MZ executable signature).' };
    }
    return { valid: true };
  }
  if (ext === '.msi') {
    const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    if (firstBytes.length < 8 || ole.some((b, i) => firstBytes[i] !== b)) {
      return { valid: false, reason: 'Invalid Windows MSI header (expected compound installer signature).' };
    }
    return { valid: true };
  }
  if (ext === '.apk' || ext === '.aab' || ext === '.zip') {
    const isPk =
      firstBytes[0] === 0x50 &&
      firstBytes[1] === 0x4b &&
      (firstBytes[2] === 0x03 || firstBytes[2] === 0x05 || firstBytes[2] === 0x07);
    if (!isPk) {
      return { valid: false, reason: `Invalid ${ext.toUpperCase()} archive header (expected PK zip signature).` };
    }
    return { valid: true };
  }
  if (ext === '.pkg') {
    const isXar =
      firstBytes[0] === 0x78 &&
      firstBytes[1] === 0x61 &&
      firstBytes[2] === 0x72 &&
      firstBytes[3] === 0x21;
    if (!isXar) {
      return { valid: false, reason: 'Invalid macOS PKG header (expected XAR archive signature).' };
    }
    return { valid: true };
  }
  return { valid: true };
}

export function isValidOfficialDownloadUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '[::]' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('127.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return trimmed.length <= 512;
  } catch {
    return false;
  }
}

export function sanitizeReleaseFilename(rawName: string, artifactId: string): string {
  const base = path.basename(rawName || '').replace(/[^a-zA-Z0-9._-]/g, '-');
  const ext = path.extname(base).toLowerCase();
  const allowed = ALLOWED_UPLOAD_EXTENSIONS[artifactId] || [];
  if (!allowed.includes(ext)) {
    throw new Error(`Unsupported file type "${ext || 'unknown'}". Allowed: ${allowed.join(', ')}`);
  }
  const cleanStem = path.basename(base, ext).replace(/-+/g, '-').slice(0, 80) || `jarvis-${artifactId}`;
  return `${cleanStem}${ext}`;
}

export function getReleasesDir(): string {
  fs.mkdirSync(RELEASES_DIR, { recursive: true });
  return RELEASES_DIR;
}

export function resolveSafeReleasePath(filename: string): string | null {
  const safeBase = path.basename(filename);
  if (!safeBase || safeBase === '.' || safeBase === '..') return null;
  const candidate = path.resolve(RELEASES_DIR, safeBase);
  if (!candidate.startsWith(RELEASES_DIR + path.sep)) return null;
  return candidate;
}

function loadConfig(): Record<string, ReleaseAdminOverride> {
  try {
    const targetFile = fs.existsSync(CONFIG_FILE)
      ? CONFIG_FILE
      : fs.existsSync(LEGACY_CONFIG_FILE)
        ? LEGACY_CONFIG_FILE
        : null;
    if (!targetFile) return {};

    const parsed = JSON.parse(fs.readFileSync(targetFile, 'utf8')) as Record<string, unknown>;
    const out: Record<string, ReleaseAdminOverride> = {};

    for (const id of Object.keys(ARTIFACT_SPECS_MAP)) {
      const raw = parsed[id];
      if (typeof raw === 'string') {
        if (raw.trim() && isValidOfficialDownloadUrl(raw)) {
          out[id] = { downloadUrl: raw.trim(), published: true };
        }
      } else if (raw && typeof raw === 'object') {
        const entry = raw as Record<string, unknown>;
        const clean: ReleaseAdminOverride = {};
        if (typeof entry.downloadUrl === 'string' && isValidOfficialDownloadUrl(entry.downloadUrl)) {
          clean.downloadUrl = entry.downloadUrl.trim();
        }
        if (typeof entry.version === 'string') {
          clean.version = entry.version.trim().slice(0, 32);
        }
        if (typeof entry.releaseNotes === 'string') {
          clean.releaseNotes = entry.releaseNotes.trim().slice(0, 1200);
        }
        if (typeof entry.published === 'boolean') {
          clean.published = entry.published;
        }
        if (typeof entry.uploadedFilename === 'string') {
          clean.uploadedFilename = path.basename(entry.uploadedFilename);
        }
        if (typeof entry.uploadedSizeBytes === 'number' && Number.isFinite(entry.uploadedSizeBytes)) {
          clean.uploadedSizeBytes = Math.max(0, Math.floor(entry.uploadedSizeBytes));
        }
        if (typeof entry.uploadedSha256 === 'string' && /^[a-f0-9]{64}$/i.test(entry.uploadedSha256)) {
          clean.uploadedSha256 = entry.uploadedSha256.toLowerCase();
        }
        if (typeof entry.updatedAt === 'string') {
          clean.updatedAt = entry.updatedAt.slice(0, 40);
        }
        out[id] = clean;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeConfig(config: Record<string, ReleaseAdminOverride>): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const backupFile = path.resolve(CONFIG_DIR, 'release-config.bak.json');
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      fs.copyFileSync(CONFIG_FILE, backupFile);
    } catch {
      // Non-fatal backup error
    }
  }
  const tmpFile = path.resolve(CONFIG_DIR, `.release-config-${crypto.randomBytes(6).toString('hex')}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(tmpFile, CONFIG_FILE);
}

export function saveAdminArtifactUpdate(
  artifactId: string,
  patch: {
    downloadUrl?: string;
    version?: string;
    releaseNotes?: string;
    published?: boolean;
  },
): ReleaseManifestPayload {
  if (!ARTIFACT_SPECS_MAP[artifactId]) {
    throw new Error(`Unknown release platform: ${artifactId}`);
  }
  const config = loadConfig();
  const prev = config[artifactId] || {};
  const next: ReleaseAdminOverride = {
    ...prev,
    updatedAt: new Date().toISOString(),
  };

  if (patch.downloadUrl !== undefined) {
    const trimmed = patch.downloadUrl.trim();
    if (trimmed && !isValidOfficialDownloadUrl(trimmed)) {
      throw new Error('Download URL must be a valid public HTTPS link.');
    }
    next.downloadUrl = trimmed;
  }
  if (patch.version !== undefined) {
    next.version = patch.version.trim().slice(0, 32);
  }
  if (patch.releaseNotes !== undefined) {
    next.releaseNotes = patch.releaseNotes.trim().slice(0, 1200);
  }
  if (patch.published !== undefined) {
    next.published = Boolean(patch.published);
  }

  config[artifactId] = next;
  writeConfig(config);
  return getReleaseManifest(true);
}

export function saveUrlOverrides(nextUrls: Record<string, string>): Record<string, string> {
  const config = loadConfig();
  const cleanUrls: Record<string, string> = {};
  for (const key of Object.keys(ARTIFACT_SPECS_MAP)) {
    const raw = typeof nextUrls[key] === 'string' ? nextUrls[key].trim() : undefined;
    if (raw === undefined) continue;
    if (raw && !isValidOfficialDownloadUrl(raw)) {
      throw new Error(`Invalid HTTPS download URL for ${key}.`);
    }
    config[key] = {
      ...(config[key] || {}),
      downloadUrl: raw,
      published: raw ? (config[key]?.published ?? true) : (config[key]?.published ?? false),
      updatedAt: new Date().toISOString(),
    };
    if (raw) cleanUrls[key] = raw;
  }
  writeConfig(config);
  return cleanUrls;
}

export function registerUploadedArtifact(
  artifactId: string,
  filename: string,
  sizeBytes: number,
  sha256: string,
  meta?: { version?: string; releaseNotes?: string; published?: boolean },
): ReleaseManifestPayload {
  if (!UPLOADABLE_ARTIFACT_IDS.has(artifactId)) {
    throw new Error(`Direct file upload is not supported for ${artifactId}.`);
  }
  const config = loadConfig();
  const prev = config[artifactId] || {};

  // Delete previous uploaded file when replaced with a different filename
  if (prev.uploadedFilename && prev.uploadedFilename !== filename) {
    const oldPath = resolveSafeReleasePath(prev.uploadedFilename);
    if (oldPath && fs.existsSync(oldPath)) {
      try {
        fs.unlinkSync(oldPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  config[artifactId] = {
    ...prev,
    uploadedFilename: filename,
    uploadedSizeBytes: sizeBytes,
    uploadedSha256: sha256,
    version: meta?.version ? meta.version.trim().slice(0, 32) : prev.version,
    releaseNotes: meta?.releaseNotes ? meta.releaseNotes.trim().slice(0, 1200) : prev.releaseNotes,
    published: meta?.published !== undefined ? meta.published : true,
    updatedAt: new Date().toISOString(),
  };

  writeConfig(config);
  return getReleaseManifest(true);
}

export function removeUploadedArtifact(artifactId: string): ReleaseManifestPayload {
  if (!ARTIFACT_SPECS_MAP[artifactId]) {
    throw new Error(`Unknown release platform: ${artifactId}`);
  }
  const config = loadConfig();
  const prev = config[artifactId];
  if (prev?.uploadedFilename) {
    const oldPath = resolveSafeReleasePath(prev.uploadedFilename);
    if (oldPath && fs.existsSync(oldPath)) {
      try {
        fs.unlinkSync(oldPath);
      } catch {
        // Ignore
      }
    }
  }
  if (prev) {
    delete prev.uploadedFilename;
    delete prev.uploadedSizeBytes;
    delete prev.uploadedSha256;
    prev.updatedAt = new Date().toISOString();
    config[artifactId] = prev;
    writeConfig(config);
  }
  return getReleaseManifest(true);
}

interface ArtifactSpec {
  id: ReleasePlatformId;
  platformGroup: ReleaseArtifactInfo['platformGroup'];
  title: string;
  actionLabel: string;
  defaultFilename: string;
  formatLabel: string;
  compatibility: string;
  systemRequirements: string[];
  signingStatus: ReleaseArtifactInfo['signingStatus'];
  signingNote: string;
  installSteps: string[];
  buildNote: string;
  isStoreLink: boolean;
  defaultPublished: boolean;
}

const ARTIFACT_SPECS: ArtifactSpec[] = [
  {
    id: 'win-exe',
    platformGroup: 'windows',
    title: 'Windows — EXE Installer',
    actionLabel: 'Download EXE Installer',
    defaultFilename: `JARVIS-Setup-${INTERNAL_BUILD_VERSION}.exe`,
    formatLabel: 'NSIS Setup Installer (.exe / .zip)',
    compatibility: 'Windows 10 & Windows 11 (64-bit)',
    systemRequirements: [
      'Windows 10 (1903+) or Windows 11 (64-bit)',
      'Minimum 4 GB RAM (8 GB recommended)',
      '200 MB available disk space',
      'Microphone & internet connection for AI and voice',
    ],
    signingStatus: 'unsigned-template',
    signingNote: `Publisher metadata set to ${PUBLISHER_NAME}. Authenticode verification requires a Windows EV/OV code-signing certificate attached during release packaging.`,
    installSteps: [
      'Run the GitHub Actions workflow (.github/workflows/release-builds.yml) on windows-latest or upload a compiled .exe build in Owner Release Management.',
      'Once published, download the .exe installer and verify the SHA-256 checksum shown below.',
      'Launch JARVIS from the Start Menu and sign in with your verified Google account.',
    ],
    buildNote:
      'Windows Rust/Tauri toolchain is unavailable on this Linux host. Run the configured GitHub Actions windows-desktop job to compile JARVIS .exe, then upload or link it.',
    isStoreLink: false,
    defaultPublished: false,
  },
  {
    id: 'win-msi',
    platformGroup: 'windows',
    title: 'Windows — MSI Installer',
    actionLabel: 'Download MSI Installer',
    defaultFilename: `JARVIS-Setup-${INTERNAL_BUILD_VERSION}.msi`,
    formatLabel: 'Windows Enterprise Installer (.msi)',
    compatibility: 'Windows 10 & Windows 11 (64-bit)',
    systemRequirements: [
      'Windows 10 (1903+) or Windows 11 (64-bit)',
      'Minimum 4 GB RAM (8 GB recommended)',
      '200 MB available disk space',
      'Supports standard Windows Installer deployment',
    ],
    signingStatus: 'unsigned-template',
    signingNote: `Publisher metadata set to ${PUBLISHER_NAME}. Requires WiX Toolset on Windows runners during Tauri MSI bundling.`,
    installSteps: [
      'Trigger the configured windows-desktop job in .github/workflows/release-builds.yml to build both .exe and .msi targets.',
      'Upload the generated .msi file or link its verified HTTPS URL in Owner Release Management.',
      'Verify the SHA-256 checksum after downloading.',
    ],
    buildNote:
      'WiX/Tauri MSI bundler requires Windows + Rust. The CI target is enabled in src-tauri/tauri.conf.json and .github/workflows/release-builds.yml.',
    isStoreLink: false,
    defaultPublished: false,
  },
  {
    id: 'android-apk',
    platformGroup: 'android',
    title: 'Android — Direct APK',
    actionLabel: 'Download APK',
    defaultFilename: `jarvis-android-${INTERNAL_BUILD_VERSION}.apk`,
    formatLabel: 'Android Installation Package (.apk)',
    compatibility: 'Android 9.0+ phones & tablets',
    systemRequirements: [
      'Android 9.0 (Pie) or newer',
      'Minimum 3 GB RAM recommended',
      '120 MB free storage',
      'Microphone permission for voice chat',
    ],
    signingStatus: 'unsigned-template',
    signingNote: `Application ID com.ayoushhasanratul.jarvis. APK signing requires your Android release keystore (.jks).`,
    installSteps: [
      'Run the android-mobile job in .github/workflows/release-builds.yml (Java 21 + Android SDK + Capacitor) to compile the APK.',
      'Sign the APK with your release keystore, then upload it or link its verified HTTPS URL in Owner Release Management.',
      'On Android, tap the downloaded APK and grant microphone access after sign-in.',
    ],
    buildNote:
      'Java/Gradle/Android SDK are unavailable on this host. Build via .github/workflows/release-builds.yml and upload the signed .apk.',
    isStoreLink: false,
    defaultPublished: false,
  },
  {
    id: 'android-aab',
    platformGroup: 'android',
    title: 'Android — Google Play AAB',
    actionLabel: 'Download Play AAB',
    defaultFilename: `jarvis-android-${INTERNAL_BUILD_VERSION}.aab`,
    formatLabel: 'Android App Bundle (.aab)',
    compatibility: 'Google Play Console Upload Bundle',
    systemRequirements: [
      'Google Play Developer Console account',
      'Signed with your Play upload keystore (.jks)',
      'Target Android API 34+ via Capacitor Gradle build',
    ],
    signingStatus: 'unsigned-template',
    signingNote: `For Google Play Console submission under ${PUBLISHER_NAME}. Do not distribute raw .aab files directly to end-user phones.`,
    installSteps: [
      'Run the android-mobile workflow in .github/workflows/release-builds.yml (runs ./gradlew bundleRelease).',
      'Upload the signed .aab artifact to Google Play Console or archive it securely via Owner Release Management.',
    ],
    buildNote:
      'Requires Java 21 & Android SDK to generate the .aab bundle. Configured in .github/workflows/release-builds.yml.',
    isStoreLink: false,
    defaultPublished: false,
  },
  {
    id: 'android-play',
    platformGroup: 'android',
    title: 'Android — Google Play Store',
    actionLabel: 'Get on Google Play',
    defaultFilename: 'Google Play Listing',
    formatLabel: 'Official Google Play Store Release',
    compatibility: 'Android 9.0+ phones & tablets',
    systemRequirements: [
      'Android 9.0 or newer with Google Play Services',
      'Active Google account for automatic updates',
      '120 MB free storage',
    ],
    signingStatus: 'store-listing',
    signingNote: `Google Play publishing requires an Android App Bundle (.aab) signed with your Play upload key under ${PUBLISHER_NAME}.`,
    installSteps: [
      'Submit the signed .aab bundle to Google Play Console.',
      'Once approved, paste the verified https://play.google.com/store/apps/... URL in Owner Release Management to activate this button.',
    ],
    buildNote:
      'Requires Google Play Console publication. Paste the live Play Store HTTPS link in Owner Release Management to activate immediately.',
    isStoreLink: true,
    defaultPublished: false,
  },
  {
    id: 'ios-appstore',
    platformGroup: 'ios',
    title: 'iPhone / iPad — Apple App Store',
    actionLabel: 'Download on App Store',
    defaultFilename: 'Apple App Store Listing',
    formatLabel: 'Official iOS / iPadOS App Store Release',
    compatibility: 'iPhone & iPad (iOS / iPadOS 16.4+)',
    systemRequirements: [
      'iPhone or iPad running iOS 16.4 or newer',
      '150 MB free storage',
      'Microphone access for voice assistant features',
    ],
    signingStatus: 'store-listing',
    signingNote: `App Store distribution requires macOS Xcode and an Apple Developer membership under ${PUBLISHER_NAME}.`,
    installSteps: [
      'Run the ios-prep workflow in .github/workflows/release-builds.yml on macos-latest to export the Capacitor Xcode workspace.',
      'Sign and upload to App Store Connect, then attach the verified https://apps.apple.com/... link in Owner Release Management.',
      'Today on iPhone/iPad, open JARVIS in Safari -> Share -> Add to Home Screen to install the full-screen Web App immediately.',
    ],
    buildNote:
      'Requires macOS Xcode & Apple Developer signing. Install JARVIS immediately on iPhone/iPad via Safari Share -> Add to Home Screen.',
    isStoreLink: true,
    defaultPublished: false,
  },
  {
    id: 'macos-installer',
    platformGroup: 'macos',
    title: 'macOS — Disk Image Installer',
    actionLabel: 'Download macOS Installer',
    defaultFilename: `JARVIS-macOS-${INTERNAL_BUILD_VERSION}.dmg`,
    formatLabel: 'macOS Disk Image (.dmg / .pkg)',
    compatibility: 'macOS 12 Monterey+ (Apple Silicon & Intel)',
    systemRequirements: [
      'macOS 12 Monterey or newer',
      'Apple Silicon (M1/M2/M3/M4) or 64-bit Intel Mac',
      'Minimum 4 GB RAM, 200 MB available storage',
      'Microphone permission for voice interaction',
    ],
    signingStatus: 'unsigned-template',
    signingNote: `macOS notarization requires an Apple Developer ID Application certificate under ${PUBLISHER_NAME}.`,
    installSteps: [
      'Run the macos-desktop job in .github/workflows/release-builds.yml on macos-latest to compile the Tauri .dmg bundle.',
      'Upload the .dmg/.pkg installer or link its verified HTTPS URL in Owner Release Management.',
      'Open the disk image, drag JARVIS into Applications, and sign in with Google.',
    ],
    buildNote:
      'macOS DMG bundling requires a macOS host with Rust/Xcode tools. Configured in .github/workflows/release-builds.yml.',
    isStoreLink: false,
    defaultPublished: false,
  },
  {
    id: 'web-app',
    platformGroup: 'web',
    title: 'Web — Instant JARVIS App (PWA)',
    actionLabel: 'Open JARVIS Web App',
    defaultFilename: 'JARVIS Progressive Web App',
    formatLabel: 'Instant Cross-Platform Web App (PWA)',
    compatibility: 'Chrome, Edge, Safari, Firefox on Desktop, Mobile & Tablet',
    systemRequirements: [
      'Any modern Chromium, Safari, or Firefox browser',
      'No manual installation required — works immediately',
      'Optional home-screen / desktop install via browser PWA prompt',
    ],
    signingStatus: 'web-live',
    signingNote: 'Served over encrypted HTTPS with verified Google authentication and Content Security Policy.',
    installSteps: [
      'Click "Open JARVIS Web App" to launch immediately in your browser.',
      'On Chrome or Edge, click "Install as Standalone App" to add JARVIS to your desktop or dock.',
      'On iPhone/iPad Safari, tap Share -> Add to Home Screen for a full-screen app experience.',
    ],
    buildNote: 'Live and ready on every desktop, tablet, and mobile browser today.',
    isStoreLink: false,
    defaultPublished: true,
  },
];

const ARTIFACT_SPECS_MAP: Record<string, ArtifactSpec> = Object.fromEntries(
  ARTIFACT_SPECS.map((s) => [s.id, s]),
);

function inspectArtifact(
  spec: ArtifactSpec,
  overrides: Record<string, ReleaseAdminOverride>,
  includeAdmin: boolean,
): ReleaseArtifactInfo {
  const ov = overrides[spec.id] || {};
  const version = ov.version || INTERNAL_BUILD_VERSION;
  const releaseNotes = ov.releaseNotes || '';
  const updatedAt = ov.updatedAt || '2026-12-21';

  // Always-available Web App entry
  if (spec.id === 'web-app') {
    return {
      id: spec.id,
      platformGroup: spec.platformGroup,
      title: spec.title,
      actionLabel: spec.actionLabel,
      filename: spec.defaultFilename,
      formatLabel: spec.formatLabel,
      version,
      releaseNotes: releaseNotes || 'Instant streaming AI, voice assistant, studios, memory vault, and notes.',
      published: ov.published ?? true,
      available: ov.published ?? true,
      sourceType: 'web-app',
      sizeBytes: 0,
      sha256: '',
      downloadUrl: '/',
      compatibility: spec.compatibility,
      systemRequirements: spec.systemRequirements,
      signingStatus: spec.signingStatus,
      signingNote: spec.signingNote,
      installSteps: spec.installSteps,
      buildNote: spec.buildNote,
      updatedAt,
      isStoreLink: false,
    };
  }

  // 1) Check uploaded / local file inside /releases/
  const candidateName = ov.uploadedFilename || spec.defaultFilename;
  const localPath = resolveSafeReleasePath(candidateName);
  const hasLocalFile = Boolean(localPath && fs.existsSync(localPath) && fs.statSync(localPath).isFile());
  const publishedFlag = ov.published !== undefined ? ov.published : spec.defaultPublished || hasLocalFile;

  if (hasLocalFile && localPath && (publishedFlag || includeAdmin)) {
    const stat = fs.statSync(localPath);
    let sha256 = ov.uploadedSha256 || '';
    if (!sha256 && stat.size <= 80 * 1024 * 1024) {
      sha256 = crypto.createHash('sha256').update(fs.readFileSync(localPath)).digest('hex');
    }
    return {
      id: spec.id,
      platformGroup: spec.platformGroup,
      title: spec.title,
      actionLabel: spec.actionLabel,
      filename: path.basename(localPath),
      formatLabel: spec.formatLabel,
      version,
      releaseNotes,
      published: publishedFlag,
      available: publishedFlag,
      sourceType: 'local-file',
      sizeBytes: stat.size,
      sha256,
      downloadUrl: `/api/releases/download/${spec.id}`,
      compatibility: spec.compatibility,
      systemRequirements: spec.systemRequirements,
      signingStatus: spec.signingStatus,
      signingNote: spec.signingNote,
      installSteps: spec.installSteps,
      buildNote: spec.buildNote,
      updatedAt,
      isStoreLink: false,
    };
  }

  // 2) Check configured verified HTTPS external URL (override or env)
  const externalUrl = ov.downloadUrl || getEnvDownloadUrl(spec.id);
  const hasValidExternal = Boolean(externalUrl && isValidOfficialDownloadUrl(externalUrl));
  const extPublished = ov.published !== undefined ? ov.published : hasValidExternal;

  if (hasValidExternal && (extPublished || includeAdmin)) {
    return {
      id: spec.id,
      platformGroup: spec.platformGroup,
      title: spec.title,
      actionLabel: spec.actionLabel,
      filename: spec.defaultFilename,
      formatLabel: spec.formatLabel,
      version,
      releaseNotes,
      published: extPublished,
      available: extPublished,
      sourceType: 'external-url',
      sizeBytes: 0,
      sha256: '',
      downloadUrl: externalUrl,
      compatibility: spec.compatibility,
      systemRequirements: spec.systemRequirements,
      signingStatus: spec.isStoreLink ? 'store-listing' : 'unverified-external',
      signingNote: spec.signingNote,
      installSteps: spec.installSteps,
      buildNote: spec.buildNote,
      updatedAt,
      isStoreLink: spec.isStoreLink,
    };
  }

  // 3) Pipeline-ready state — never return a fake or broken link
  return {
    id: spec.id,
    platformGroup: spec.platformGroup,
    title: spec.title,
    actionLabel: spec.actionLabel,
    filename: spec.defaultFilename,
    formatLabel: spec.formatLabel,
    version,
    releaseNotes,
    published: false,
    available: false,
    sourceType: 'unavailable',
    sizeBytes: 0,
    sha256: '',
    downloadUrl: '',
    compatibility: spec.compatibility,
    systemRequirements: spec.systemRequirements,
    signingStatus: spec.signingStatus,
    signingNote: spec.signingNote,
    installSteps: spec.installSteps,
    buildNote: spec.buildNote,
    updatedAt,
    isStoreLink: spec.isStoreLink,
  };
}

export function getReleaseManifest(includeAdmin = false): ReleaseManifestPayload {
  const overrides = loadConfig();
  const configuredUrls: Record<string, string> = {};
  if (includeAdmin) {
    for (const id of Object.keys(ARTIFACT_SPECS_MAP)) {
      const val = overrides[id]?.downloadUrl || getEnvDownloadUrl(id);
      if (val) configuredUrls[id] = val;
    }
  }

  return {
    appName: 'JARVIS',
    appVersion: INTERNAL_BUILD_VERSION,
    publisher: PUBLISHER_NAME,
    creatorCredit: CREATOR_CREDIT,
    releaseDate: '2026-12-21',
    artifacts: ARTIFACT_SPECS.map((spec) => inspectArtifact(spec, overrides, includeAdmin)),
    configuredUrls,
    ...(includeAdmin ? { adminOverrides: overrides } : {}),
    signingRequirementsNote:
      'Windows Authenticode signing requires an OV/EV code-signing certificate; Google Play publishing requires an upload-signed AAB; macOS notarization and iOS App Store distribution require an Apple Developer membership and Xcode.',
  };
}

export function resolveDownloadableArtifact(
  artifactId: string,
): { filePath: string; filename: string; sizeBytes: number } | null {
  const spec = ARTIFACT_SPECS_MAP[artifactId];
  if (!spec || spec.id === 'web-app') return null;

  const overrides = loadConfig();
  const ov = overrides[artifactId] || {};
  const filename = ov.uploadedFilename || spec.defaultFilename;
  const candidatePath = resolveSafeReleasePath(filename);
  if (!candidatePath || !fs.existsSync(candidatePath) || !fs.statSync(candidatePath).isFile()) {
    return null;
  }

  // Match inspectArtifact publish logic: any verified local file in /releases/ is downloadable unless explicitly unpublished
  const isPublished = ov.published !== undefined ? ov.published : true;
  if (!isPublished) return null;

  return {
    filePath: candidatePath,
    filename: path.basename(candidatePath),
    sizeBytes: fs.statSync(candidatePath).size,
  };
}
