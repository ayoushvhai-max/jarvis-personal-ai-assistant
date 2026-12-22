import { getFreshIdToken } from './firebase';
import type {
  AssistantMode,
  ChatAttachment,
  ImageAspectRatio,
  ImageQuality,
  ImageStyle,
  MemoryItem,
  NoteProposalPayload,
  OwnerProfile,
  ProviderSummary,
  ReasoningMode,
  ReleaseManifest,
  ReleaseNoteInput,
  ReleaseNotesResponse,
  VideoAspectRatio,
  VideoDuration,
  VideoJobStatus,
  VideoResolution,
  VoiceChoice,
} from '../types/jarvis';

async function authHeaders(json = true): Promise<Record<string, string>> {
  const token = await getFreshIdToken();
  return json
    ? {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      }
    : {
        Authorization: `Bearer ${token}`,
      };
}

export async function fetchProviders(forceCheck = false): Promise<ProviderSummary[]> {
  const headers = await authHeaders();
  const res = await fetch(forceCheck ? '/api/providers?check=1' : '/api/providers', { headers });
  const data = (await res.json()) as { providers?: ProviderSummary[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load AI providers.');
  }
  return data.providers || [];
}

export interface ChatApiResult {
  reply: string;
  language: 'en' | 'bn' | 'mixed';
  citations: Array<{ url: string; title: string }>;
  memoryProposal: string;
  noteProposal?: NoteProposalPayload | null;
  providerUsed: string;
  modelUsed: string;
  fallbackUsed?: boolean;
}

export interface StreamChatParams {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: ChatAttachment[];
  profile: OwnerProfile;
  memories: MemoryItem[];
  reasoningMode: ReasoningMode;
  mode: AssistantMode;
  webSearch: boolean;
  providerId: 'gemini' | 'compatible';
  preferredFastModel?: string;
  preferredDeepModel?: string;
  signal?: AbortSignal;
  onMeta?: (info: { modelUsed: string; providerUsed: string }) => void;
  onStatus?: (message: string) => void;
  onDelta: (deltaText: string, accumulated: string) => void;
  onTiming?: (metrics: { connectMs: number; ttftMs: number; totalAiMs: number }) => void;
}

export async function streamChatMessage(params: StreamChatParams): Promise<ChatApiResult> {
  const tStart = performance.now();
  const headers = await authHeaders();
  const timeoutController = new AbortController();
  let timedOut = false;
  const connectTimer = window.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, 15_000);

  const forwardAbort = () => timeoutController.abort();
  params.signal?.addEventListener('abort', forwardAbort, { once: true });

  let res: Response;
  try {
    res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers,
      signal: timeoutController.signal,
      body: JSON.stringify({
        message: params.message,
        history: params.history,
        attachments: (params.attachments || []).map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          dataBase64: a.dataBase64,
          textContent: a.textContent,
        })),
        profile: {
          displayName: params.profile.displayName,
          preferredTitle: params.profile.preferredTitle,
          assistantName: params.profile.assistantName,
          primaryLanguage: params.profile.primaryLanguage,
          ownerBio: params.profile.ownerBio,
        },
        memories: params.memories.map((m) => ({
          content: m.content,
          category: m.category,
          importance: m.importance,
          pinned: m.pinned,
        })),
        reasoningMode: params.reasoningMode,
        mode: params.mode,
        webSearch: params.webSearch,
        providerId: params.providerId,
        preferredFastModel: params.preferredFastModel,
        preferredDeepModel: params.preferredDeepModel,
      }),
    });
  } catch (err) {
    window.clearTimeout(connectTimer);
    params.signal?.removeEventListener('abort', forwardAbort);
    if (timedOut) {
      throw new Error('Connection timed out waiting for JARVIS to respond. Please try again.');
    }
    throw err;
  }

  window.clearTimeout(connectTimer);
  const connectMs = Math.round(performance.now() - tStart);
  let ttftMs = 0;

  try {
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || `Request failed (${res.status}).`);
    }

    if (!res.body) {
      throw new Error('Streaming is not supported by this response.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';
    let finalResult: ChatApiResult | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      const processEventBlock = (rawBlock: string) => {
        const dataLine = rawBlock
          .split('\n')
          .find((l) => l.startsWith('data:'));
        if (!dataLine) return;

        const jsonText = dataLine.slice(5).trim();
        if (!jsonText) return;

        let parsed: {
          type: 'meta' | 'status' | 'delta' | 'done' | 'error';
          modelUsed?: string;
          providerUsed?: string;
          message?: string;
          text?: string;
          payload?: ChatApiResult;
          error?: string;
        };

        try {
          parsed = JSON.parse(jsonText);
        } catch {
          return;
        }

        if (parsed.type === 'meta' && parsed.modelUsed && parsed.providerUsed) {
          params.onMeta?.({ modelUsed: parsed.modelUsed, providerUsed: parsed.providerUsed });
        } else if (parsed.type === 'status' && parsed.message) {
          params.onStatus?.(parsed.message);
        } else if (parsed.type === 'delta' && parsed.text) {
          if (!ttftMs) {
            ttftMs = Math.round(performance.now() - tStart);
          }
          accumulated += parsed.text;
          params.onDelta(parsed.text, accumulated);
        } else if (parsed.type === 'done' && parsed.payload) {
          finalResult = parsed.payload;
        } else if (parsed.type === 'error') {
          throw new Error(parsed.error || 'AI stream encountered an error.');
        }
      };

      for (const rawBlock of events) {
        processEventBlock(rawBlock);
      }
    }

    if (buffer.trim()) {
      const dataLine = buffer
        .split('\n')
        .find((l) => l.startsWith('data:'));
      if (dataLine) {
        try {
          const parsed = JSON.parse(dataLine.slice(5).trim()) as {
            type: 'meta' | 'status' | 'delta' | 'done' | 'error';
            text?: string;
            payload?: ChatApiResult;
            error?: string;
          };
          if (parsed.type === 'delta' && parsed.text) {
            accumulated += parsed.text;
            params.onDelta(parsed.text, accumulated);
          } else if (parsed.type === 'done' && parsed.payload) {
            finalResult = parsed.payload;
          } else if (parsed.type === 'error') {
            throw new Error(parsed.error || 'AI stream encountered an error.');
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
            throw parseErr;
          }
        }
      }
    }

    const totalAiMs = Math.round(performance.now() - tStart);
    params.onTiming?.({
      connectMs,
      ttftMs: ttftMs || totalAiMs,
      totalAiMs,
    });

    if (!finalResult) {
      if (accumulated.trim()) {
        return {
          reply: accumulated.trim(),
          language: 'en',
          citations: [],
          memoryProposal: '',
          noteProposal: null,
          providerUsed: 'Google Gemini Neural Engine',
          modelUsed: 'gemini-3.5-flash-lite',
        };
      }
      throw new Error('Response stream closed before completion.');
    }

    return finalResult;
  } finally {
    params.signal?.removeEventListener('abort', forwardAbort);
  }
}

export async function sendChatMessage(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  profile: OwnerProfile;
  memories: MemoryItem[];
  reasoningMode: ReasoningMode;
  mode: AssistantMode;
  webSearch: boolean;
  providerId: 'gemini' | 'compatible';
}): Promise<ChatApiResult> {
  const headers = await authHeaders();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message: params.message,
      history: params.history,
      profile: {
        displayName: params.profile.displayName,
        preferredTitle: params.profile.preferredTitle,
        assistantName: params.profile.assistantName,
        primaryLanguage: params.profile.primaryLanguage,
        ownerBio: params.profile.ownerBio,
      },
      memories: params.memories.map((m) => ({
        content: m.content,
        category: m.category,
        importance: m.importance,
        pinned: m.pinned,
      })),
      reasoningMode: params.reasoningMode,
      mode: params.mode,
      webSearch: params.webSearch,
      providerId: params.providerId,
    }),
  });

  const data = (await res.json()) as ChatApiResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'JARVIS could not process that request.');
  }
  return data;
}

let clientTtsCooldownUntil = 0;

export function isClientNeuralTtsCoolingDown(): boolean {
  return Date.now() < clientTtsCooldownUntil;
}

export async function requestSpeechAudio(params: {
  text: string;
  language: 'en' | 'bn' | 'mixed';
  voice: VoiceChoice;
  signal?: AbortSignal;
}): Promise<{ audioBase64: string; mimeType: string }> {
  if (isClientNeuralTtsCoolingDown()) {
    throw new Error('TTS_QUOTA_EXHAUSTED');
  }
  const headers = await authHeaders();
  const res = await fetch('/api/voice/tts', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      text: params.text,
      language: params.language,
      voice: params.voice,
    }),
  });
  const data = (await res.json()) as {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
    code?: string;
  };
  if (res.status === 429 || data.code === 'TTS_QUOTA_EXHAUSTED') {
    clientTtsCooldownUntil = Date.now() + 5 * 60_000;
    throw new Error('TTS_QUOTA_EXHAUSTED');
  }
  if (!res.ok || !data.audioBase64) {
    throw new Error(data.error || 'Voice synthesis failed.');
  }
  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
  };
}

export async function streamSpeechPcm(params: {
  text: string;
  language: 'en' | 'bn' | 'mixed';
  voice: VoiceChoice;
  signal?: AbortSignal;
  onPcmChunk: (pcmBytes: Uint8Array) => void;
}): Promise<void> {
  if (isClientNeuralTtsCoolingDown()) {
    throw new Error('TTS_QUOTA_EXHAUSTED');
  }
  const headers = await authHeaders();
  const res = await fetch('/api/voice/tts/stream', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      text: params.text,
      language: params.language,
      voice: params.voice,
    }),
  });
  if (res.status === 429) {
    clientTtsCooldownUntil = Date.now() + 5 * 60_000;
    throw new Error('TTS_QUOTA_EXHAUSTED');
  }
  if (!res.ok || !res.body) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    if (errBody.code === 'TTS_QUOTA_EXHAUSTED') {
      clientTtsCooldownUntil = Date.now() + 5 * 60_000;
      throw new Error('TTS_QUOTA_EXHAUSTED');
    }
    throw new Error(errBody.error || 'Streaming voice synthesis failed.');
  }

  const reader = res.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      params.onPcmChunk(value);
    }
  }
}

export async function transcribeAudioClip(params: {
  audioBase64: string;
  mimeType: string;
  languageHint: 'auto' | 'en' | 'bn';
}): Promise<string> {
  const headers = await authHeaders();
  const res = await fetch('/api/voice/transcribe', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { text?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Audio transcription failed.');
  }
  return data.text || '';
}

export interface ImageGenApiResult {
  mediaFileId: string;
  imageBase64: string;
  mimeType: string;
  sizeBytes: number;
  modelUsed: string;
  style: ImageStyle;
  aspectRatio: ImageAspectRatio;
  resolution: string;
}

export async function generateImage(params: {
  prompt: string;
  style: ImageStyle;
  aspectRatio: ImageAspectRatio;
  quality: ImageQuality;
}): Promise<ImageGenApiResult> {
  const headers = await authHeaders();
  const res = await fetch('/api/images/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as ImageGenApiResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Image generation failed.');
  }
  return data;
}

export async function startVideoJob(params: {
  prompt: string;
  aspectRatio: VideoAspectRatio;
  duration: VideoDuration;
  resolution: VideoResolution;
  sourceImageBase64?: string;
  sourceImageMimeType?: string;
}): Promise<VideoJobStatus> {
  const headers = await authHeaders();
  const res = await fetch('/api/videos/jobs', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as VideoJobStatus & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not start video generation.');
  }
  return data;
}

export async function pollVideoJob(jobId: string): Promise<VideoJobStatus> {
  const headers = await authHeaders();
  const res = await fetch(`/api/videos/jobs/${encodeURIComponent(jobId)}`, { headers });
  const data = (await res.json()) as VideoJobStatus & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to read video job status.');
  }
  return data;
}

export async function fetchMediaBlobUrl(mediaFileId: string): Promise<string> {
  const headers = await authHeaders(false);
  const res = await fetch(`/api/media/${encodeURIComponent(mediaFileId)}`, { headers });
  if (!res.ok) {
    throw new Error('Stored media file is unavailable on this server session.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadMediaFile(mediaFileId: string, filename: string): Promise<void> {
  const headers = await authHeaders(false);
  const res = await fetch(`/api/media/${encodeURIComponent(mediaFileId)}?download=1`, { headers });
  if (!res.ok) {
    throw new Error('Media download failed.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function fetchReleaseManifest(): Promise<ReleaseManifest> {
  const res = await fetch('/api/releases');
  const data = (await res.json()) as ReleaseManifest & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load release manifest.');
  }
  return data;
}

export async function fetchAdminReleaseManifest(): Promise<{ isAdmin: boolean; manifest: ReleaseManifest } | null> {
  try {
    const headers = await authHeaders(false);
    const res = await fetch('/api/releases/admin', { headers });
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) return null;
    return (await res.json()) as { isAdmin: boolean; manifest: ReleaseManifest };
  } catch {
    return null;
  }
}

export async function updateReleaseUrls(urls: Record<string, string>): Promise<ReleaseManifest> {
  const headers = await authHeaders();
  const res = await fetch('/api/releases/config', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ urls }),
  });
  const data = (await res.json()) as ReleaseManifest & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update release URLs.');
  }
  return data;
}

export async function updateAdminRelease(
  artifactId: string,
  patch: {
    downloadUrl?: string;
    version?: string;
    releaseNotes?: string;
    published?: boolean;
  },
): Promise<ReleaseManifest> {
  const headers = await authHeaders();
  const res = await fetch(`/api/releases/admin/${encodeURIComponent(artifactId)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as ReleaseManifest & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update release entry.');
  }
  return data;
}

export async function uploadReleaseBinary(params: {
  artifactId: string;
  file: File;
  version?: string;
  releaseNotes?: string;
  published?: boolean;
  onProgress?: (percent: number) => void;
}): Promise<ReleaseManifest> {
  const token = await getFreshIdToken();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/releases/upload/${encodeURIComponent(params.artifactId)}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(params.file.name));
    if (params.version !== undefined) {
      xhr.setRequestHeader('X-Release-Version', encodeURIComponent(params.version));
    }
    if (params.releaseNotes !== undefined) {
      xhr.setRequestHeader('X-Release-Notes', encodeURIComponent(params.releaseNotes));
    }
    xhr.setRequestHeader('X-Release-Published', params.published === false ? '0' : '1');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        params.onProgress?.(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };
    xhr.onerror = () => reject(new Error('Upload interrupted by a network error.'));
    xhr.onabort = () => reject(new Error('Upload canceled.'));
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as ReleaseManifest & { error?: string };
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          reject(new Error(data.error || `Upload failed (HTTP ${xhr.status}).`));
        }
      } catch {
        reject(new Error(`Upload failed (HTTP ${xhr.status}).`));
      }
    };
    xhr.send(params.file);
  });
}

export async function deleteUploadedRelease(artifactId: string): Promise<ReleaseManifest> {
  const headers = await authHeaders(false);
  const res = await fetch(`/api/releases/upload/${encodeURIComponent(artifactId)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json()) as ReleaseManifest & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete uploaded build.');
  }
  return data;
}

async function computeBlobSha256(blob: Blob): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return '';
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function downloadFileWithProgress(params: {
  url: string;
  filename: string;
  expectedSizeBytes?: number;
  expectedSha256?: string;
  signal?: AbortSignal;
  onProgress?: (info: { loadedBytes: number; totalBytes: number; percent: number | null }) => void;
}): Promise<{ verified: boolean }> {
  const res = await fetch(params.url, { signal: params.signal });
  if (!res.ok) {
    const errText = await res.json().catch(() => ({} as { error?: string }));
    throw new Error(errText.error || `Download failed (HTTP ${res.status}).`);
  }

  const headerLen = Number(res.headers.get('content-length') || 0);
  const totalBytes = headerLen || params.expectedSizeBytes || 0;

  let blob: Blob;
  if (!res.body) {
    blob = await res.blob();
    params.onProgress?.({ loadedBytes: blob.size, totalBytes: blob.size, percent: 100 });
  } else {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        params.onProgress?.({
          loadedBytes,
          totalBytes,
          percent: totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : null,
        });
      }
    }

    blob = new Blob(chunks as BlobPart[]);
  }

  let verified = false;
  if (params.expectedSha256 && /^[a-f0-9]{64}$/i.test(params.expectedSha256)) {
    const actual = await computeBlobSha256(blob);
    if (actual) {
      if (actual.toLowerCase() !== params.expectedSha256.toLowerCase()) {
        throw new Error(
          'Security check failed: downloaded file checksum does not match the official SHA-256 hash. Please retry.',
        );
      }
      verified = true;
    }
  }

  const objUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objUrl;
  link.download = params.filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
  return { verified };
}

export async function fetchReleaseNotes(): Promise<ReleaseNotesResponse> {
  const res = await fetch('/api/release-notes');
  const data = (await res.json()) as ReleaseNotesResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load release notes.');
  }
  return data;
}

export async function fetchAdminReleaseNotes(): Promise<(ReleaseNotesResponse & { isAdmin: boolean }) | null> {
  try {
    const headers = await authHeaders(false);
    const res = await fetch('/api/release-notes/admin', { headers });
    if (res.status === 401 || res.status === 403 || !res.ok) return null;
    return (await res.json()) as ReleaseNotesResponse & { isAdmin: boolean };
  } catch {
    return null;
  }
}

export async function createReleaseNote(input: ReleaseNoteInput): Promise<ReleaseNotesResponse & { isAdmin: boolean }> {
  const headers = await authHeaders();
  const res = await fetch('/api/release-notes/admin', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as ReleaseNotesResponse & { isAdmin: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to create release note.');
  }
  return data;
}

export async function updateReleaseNote(
  id: string,
  input: Partial<ReleaseNoteInput>,
): Promise<ReleaseNotesResponse & { isAdmin: boolean }> {
  const headers = await authHeaders();
  const res = await fetch(`/api/release-notes/admin/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as ReleaseNotesResponse & { isAdmin: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update release note.');
  }
  return data;
}

export async function deleteReleaseNote(id: string): Promise<ReleaseNotesResponse & { isAdmin: boolean }> {
  const headers = await authHeaders(false);
  const res = await fetch(`/api/release-notes/admin/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json()) as ReleaseNotesResponse & { isAdmin: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete release note.');
  }
  return data;
}

