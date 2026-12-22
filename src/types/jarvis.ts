export type PrimaryLanguage = 'auto' | 'en' | 'bn';
export type VoiceGender = 'male' | 'neutral';
export type VoiceChoice = 'Charon' | 'Fenrir' | 'Puck' | 'Kore' | 'Zephyr';
export type MemoryCategory = 'preference' | 'identity' | 'project' | 'rule' | 'fact';
export type MemoryImportance = 'high' | 'normal';
export type MemorySource = 'explicit' | 'assistant_approved';
export type AssistantMode = 'general' | 'coding' | 'research' | 'translate' | 'voice';
export type ReasoningMode = 'quick' | 'balanced' | 'deep';
export type WorkspaceTab = 'home' | 'chat' | 'images' | 'videos' | 'notes' | 'memory' | 'downloads' | 'releases' | 'settings' | 'about';
export type PerformanceSetting = 'auto' | 'low' | 'balanced' | 'high';
export type ResolvedPerformanceMode = 'low' | 'balanced' | 'high';
export type NoteKind = 'note' | 'reminder';

export type ImageStyle =
  | 'realistic'
  | 'anime'
  | '3d'
  | 'wallpaper'
  | 'cinematic'
  | 'digital_art'
  | 'minimal';

export type ImageAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
export type ImageQuality = 'standard' | 'hd';

export type VideoAspectRatio = '16:9' | '9:16';
export type VideoDuration = '5s' | '8s' | '10s' | '15s';
export type VideoResolution = '720p' | '1080p';

export const CURRENT_APP_VERSION = '2.3.0';

export function isVersionNewer(candidate: string, current: string): boolean {
  const c = candidate.split('.').map((n) => parseInt(n, 10) || 0);
  const b = current.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(c.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (c[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export const OFFICIAL_IDENTITY = {
  APP_NAME: 'JARVIS',
  VERSION: CURRENT_APP_VERSION,
  INVENTOR: 'Ayoush Hasan Ratul',
  PUBLISHER: 'Ayoush Hasan Ratul',
  CREDIT: 'Invented and Created by Ayoush Hasan Ratul',
} as const;

export const VALIDATION_LIMITS = {
  DISPLAY_NAME_MAX: 100,
  PREFERRED_TITLE_MAX: 60,
  ASSISTANT_NAME_MAX: 40,
  OWNER_BIO_MAX: 1000,
  MEMORY_CONTENT_MAX: 1000,
  CONVERSATION_TITLE_MAX: 160,
  MESSAGE_PREVIEW_MAX: 240,
  MESSAGE_CONTENT_MAX: 24000,
  CITATIONS_MAX: 15,
  CITATION_URL_MAX: 512,
  CITATION_TITLE_MAX: 200,
  MEMORY_PROPOSAL_MAX: 500,
  MEDIA_PROMPT_MAX: 2000,
  NOTE_TITLE_MAX: 160,
  NOTE_CONTENT_MAX: 4000,
  NOTE_DUE_MAX: 64,
} as const;

export interface OwnerProfile {
  uid: string;
  email: string;
  displayName: string;
  preferredTitle: string;
  assistantName: string;
  primaryLanguage: PrimaryLanguage;
  voiceGender: VoiceGender;
  voiceName: VoiceChoice;
  speakingRate: number;
  ownerBio: string;
  onboardingComplete: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  content: string;
  category: MemoryCategory;
  importance: MemoryImportance;
  source: MemorySource;
  pinned: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NoteReminderItem {
  id: string;
  ownerId: string;
  kind: NoteKind;
  title: string;
  content: string;
  dueAt: string;
  completed: boolean;
  pinned: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  mode: AssistantMode;
  messageCount: number;
  lastMessagePreview: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64?: string;
  textContent?: string;
  previewUrl?: string;
}

export interface NoteProposalPayload {
  kind: 'note' | 'reminder';
  title: string;
  content: string;
  dueAt: string;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  reasoningMode: ReasoningMode;
  citationUrls: string[];
  citationTitles: string[];
  memoryProposal: string;
  createdAt?: unknown;
}

export interface MediaHistoryItem {
  id: string;
  ownerId: string;
  type: 'image' | 'video';
  prompt: string;
  style: string;
  aspectRatio: string;
  resolution: string;
  duration: string;
  modelUsed: string;
  mimeType: string;
  mediaFileId: string;
  sizeBytes: number;
  createdAt?: unknown;
}

export interface ModelStatusEntry {
  id: string;
  label: string;
  role: string;
  tier: 'free-capable' | 'paid-tier';
  available: boolean;
  note: string;
}

export interface ProviderSummary {
  id: 'gemini' | 'compatible';
  name: string;
  modelLabel: string;
  configured: boolean;
  supportsWebSearch: boolean;
  supportsVoice: boolean;
  supportsStreaming?: boolean;
  models?: ModelStatusEntry[];
}

export interface VideoJobStatus {
  jobId: string;
  status: 'queued' | 'generating' | 'downloading' | 'completed' | 'failed';
  progressMessage: string;
  elapsedSeconds: number;
  error?: string;
  result?: {
    mediaFileId: string;
    mimeType: string;
    sizeBytes: number;
    modelUsed: string;
    aspectRatio: string;
    duration: string;
    resolution: string;
    prompt: string;
  };
}

export type ReleasePlatformId =
  | 'win-exe'
  | 'win-msi'
  | 'android-apk'
  | 'android-aab'
  | 'android-play'
  | 'ios-appstore'
  | 'macos-installer'
  | 'web-app';

export interface ReleaseArtifact {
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

export interface ReleaseAdminOverride {
  downloadUrl?: string;
  version?: string;
  releaseNotes?: string;
  published?: boolean;
  updatedAt?: string;
}

export interface ReleaseManifest {
  appName: string;
  appVersion?: string;
  publisher: string;
  creatorCredit: string;
  releaseDate: string;
  artifacts: ReleaseArtifact[];
  configuredUrls: Record<string, string>;
  adminOverrides?: Record<string, ReleaseAdminOverride>;
  signingRequirementsNote: string;
}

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
  hasRealUpdateUrl: boolean;
  resolvedDownloadUrl: string;
  resolvedDownloadLabel: string;
}

export interface ReleaseNoteInput {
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
}

export interface ReleaseNotesResponse {
  publisher: string;
  currentAppVersion?: string;
  hasNewerRelease?: boolean;
  latest: ReleaseNoteRecord | null;
  releases: ReleaseNoteRecord[];
}

