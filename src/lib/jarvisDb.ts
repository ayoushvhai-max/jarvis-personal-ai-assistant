import { getFreshIdToken } from './firebase';
import {
  VALIDATION_LIMITS,
  type AssistantMode,
  type ChatMessage,
  type Conversation,
  type MediaHistoryItem,
  type MemoryCategory,
  type MemoryImportance,
  type MemoryItem,
  type MemorySource,
  type NoteKind,
  type NoteReminderItem,
  type OwnerProfile,
  type ReasoningMode,
} from '../types/jarvis';

type Unsubscribe = () => void;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getFreshIdToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function toMillis(ts: unknown): number {
  if (typeof ts === 'number') return ts;
  if (!ts || typeof ts !== 'object') return Date.now();
  const maybe = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
  if (typeof maybe.toMillis === 'function') return maybe.toMillis();
  if (typeof maybe.seconds === 'number') {
    return maybe.seconds * 1000 + Math.floor((maybe.nanoseconds || 0) / 1_000_000);
  }
  return Date.now();
}

function poll<T>(
  fetcher: () => Promise<T[]>,
  onData: (items: T[]) => void,
  onError: (err: Error) => void,
  intervalMs = 2500,
): Unsubscribe {
  let stopped = false;
  let lastJson = '';
  let timer: ReturnType<typeof setTimeout> | null = null;

  const tick = async () => {
    if (stopped) return;
    try {
      const items = await fetcher();
      const json = JSON.stringify(items);
      if (json !== lastJson) {
        lastJson = json;
        onData(items);
      }
    } catch (err) {
      onError(err instanceof Error ? err : new Error(String(err)));
    }
    if (!stopped) {
      timer = setTimeout(tick, intervalMs);
    }
  };

  void tick();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

// ---------- Profile ----------

export async function fetchOwnerProfile(_uid: string): Promise<OwnerProfile | null> {
  const data = await api<{ profile: OwnerProfile | null }>('/api/data/profile');
  return data.profile || null;
}

export async function createOwnerProfile(
  uid: string,
  email: string,
  input: {
    displayName: string;
    preferredTitle: string;
    assistantName: string;
    primaryLanguage: 'auto' | 'en' | 'bn';
    voiceGender: 'male' | 'neutral';
    voiceName: 'Charon' | 'Fenrir' | 'Puck' | 'Kore' | 'Zephyr';
    speakingRate: number;
    ownerBio: string;
    onboardingComplete: boolean;
  },
): Promise<OwnerProfile> {
  const data = await api<{ profile: OwnerProfile }>('/api/data/profile', {
    method: 'PUT',
    body: JSON.stringify({
      uid,
      email: (email || 'owner@jarvis.local').slice(0, 256),
      displayName: input.displayName.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || 'Owner',
      preferredTitle: input.preferredTitle.trim().slice(0, VALIDATION_LIMITS.PREFERRED_TITLE_MAX) || 'Sir',
      assistantName: input.assistantName.trim().slice(0, VALIDATION_LIMITS.ASSISTANT_NAME_MAX) || 'JARVIS',
      primaryLanguage: input.primaryLanguage,
      voiceGender: input.voiceGender,
      voiceName: input.voiceName,
      speakingRate: Math.min(2, Math.max(0.5, Number(input.speakingRate) || 1)),
      ownerBio: input.ownerBio.trim().slice(0, VALIDATION_LIMITS.OWNER_BIO_MAX),
      onboardingComplete: Boolean(input.onboardingComplete),
    }),
  });
  return data.profile;
}

export async function updateOwnerProfile(
  _uid: string,
  patch: Partial<{
    email: string;
    displayName: string;
    preferredTitle: string;
    assistantName: string;
    primaryLanguage: 'auto' | 'en' | 'bn';
    voiceGender: 'male' | 'neutral';
    voiceName: 'Charon' | 'Fenrir' | 'Puck' | 'Kore' | 'Zephyr';
    speakingRate: number;
    ownerBio: string;
    onboardingComplete: boolean;
  }>,
): Promise<void> {
  await api('/api/data/profile', { method: 'PUT', body: JSON.stringify(patch) });
}

// ---------- Memories ----------

export function subscribeMemories(
  _uid: string,
  onData: (items: MemoryItem[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return poll(
    async () => {
      const data = await api<{ items: MemoryItem[] }>('/api/data/memories');
      return data.items.sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
    },
    onData,
    onError,
  );
}

export async function createMemory(
  _uid: string,
  input: {
    content: string;
    category: MemoryCategory;
    importance: MemoryImportance;
    source: MemorySource;
    pinned?: boolean;
  },
): Promise<string> {
  const trimmed = input.content.trim().slice(0, VALIDATION_LIMITS.MEMORY_CONTENT_MAX);
  if (!trimmed) throw new Error('Memory content cannot be empty.');
  const data = await api<{ item: MemoryItem }>('/api/data/memories', {
    method: 'POST',
    body: JSON.stringify({ ...input, content: trimmed }),
  });
  return data.item.id;
}

export async function updateMemory(
  _uid: string,
  memoryId: string,
  patch: Partial<{
    content: string;
    category: MemoryCategory;
    importance: MemoryImportance;
    pinned: boolean;
  }>,
): Promise<void> {
  await api(`/api/data/memories/${encodeURIComponent(memoryId)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function deleteMemory(_uid: string, memoryId: string): Promise<void> {
  await api(`/api/data/memories/${encodeURIComponent(memoryId)}`, { method: 'DELETE' });
}

// ---------- Conversations ----------

export function subscribeConversations(
  _uid: string,
  onData: (items: Conversation[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return poll(
    async () => {
      const data = await api<{ items: Conversation[] }>('/api/data/conversations');
      return data.items.sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
    },
    onData,
    onError,
  );
}

export async function createConversation(
  _uid: string,
  title: string,
  mode: AssistantMode,
): Promise<string> {
  const data = await api<{ item: Conversation }>('/api/data/conversations', {
    method: 'POST',
    body: JSON.stringify({
      title: title.trim().slice(0, VALIDATION_LIMITS.CONVERSATION_TITLE_MAX) || 'New Session',
      mode,
    }),
  });
  return data.item.id;
}

export async function renameConversation(
  _uid: string,
  convId: string,
  title: string,
  mode: AssistantMode,
): Promise<void> {
  await api(`/api/data/conversations/${encodeURIComponent(convId)}`, {
    method: 'PUT',
    body: JSON.stringify({
      title: title.trim().slice(0, VALIDATION_LIMITS.CONVERSATION_TITLE_MAX) || 'Untitled',
      mode,
    }),
  });
}

export async function deleteConversation(_uid: string, convId: string): Promise<void> {
  await api(`/api/data/conversations/${encodeURIComponent(convId)}`, { method: 'DELETE' });
}

// ---------- Messages ----------

export function subscribeMessages(
  _uid: string,
  convId: string,
  onData: (items: ChatMessage[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return poll(
    async () => {
      const data = await api<{ items: ChatMessage[] }>(
        `/api/data/conversations/${encodeURIComponent(convId)}/messages`,
      );
      return data.items.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
    },
    onData,
    onError,
    1500,
  );
}

export async function addMessage(params: {
  uid: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  reasoningMode: ReasoningMode;
  citations?: Array<{ url: string; title: string }>;
  memoryProposal?: string;
  nextMessageCount: number;
}): Promise<string> {
  const data = await api<{ item: ChatMessage }>(
    `/api/data/conversations/${encodeURIComponent(params.conversationId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        role: params.role,
        content: params.content.trim().slice(0, VALIDATION_LIMITS.MESSAGE_CONTENT_MAX) || '...',
        language: params.language.slice(0, 16) || 'en',
        reasoningMode: params.reasoningMode,
        citations: (params.citations || []).slice(0, VALIDATION_LIMITS.CITATIONS_MAX),
        memoryProposal: (params.memoryProposal || '').trim().slice(0, VALIDATION_LIMITS.MEMORY_PROPOSAL_MAX),
        nextMessageCount: params.nextMessageCount,
      }),
    },
  );
  return data.item.id;
}

export async function clearMessageMemoryProposal(
  _uid: string,
  _conversationId: string,
  messageId: string,
): Promise<void> {
  await api(`/api/data/messages/${encodeURIComponent(messageId)}`, {
    method: 'PUT',
    body: JSON.stringify({ memoryProposal: '' }),
  });
}

// ---------- Media history ----------

export function subscribeMediaHistory(
  _uid: string,
  onData: (items: MediaHistoryItem[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return poll(
    async () => {
      const data = await api<{ items: MediaHistoryItem[] }>('/api/data/media');
      return data.items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    },
    onData,
    onError,
  );
}

export async function saveMediaHistoryItem(
  _uid: string,
  input: {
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
  },
): Promise<string> {
  const data = await api<{ item: MediaHistoryItem }>('/api/data/media', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.item.id;
}

export async function deleteMediaHistoryItem(_uid: string, mediaId: string): Promise<void> {
  await api(`/api/data/media/${encodeURIComponent(mediaId)}`, { method: 'DELETE' });
}

// ---------- Notes ----------

export function subscribeNotes(
  _uid: string,
  onData: (items: NoteReminderItem[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return poll(
    async () => {
      const data = await api<{ items: NoteReminderItem[] }>('/api/data/notes');
      return data.items.sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || toMillis(b.updatedAt) - toMillis(a.updatedAt),
      );
    },
    onData,
    onError,
  );
}

export async function createNote(
  _uid: string,
  input: {
    kind: NoteKind;
    title: string;
    content: string;
    dueAt?: string;
    pinned?: boolean;
  },
): Promise<string> {
  const cleanTitle = input.title.trim().slice(0, VALIDATION_LIMITS.NOTE_TITLE_MAX);
  if (!cleanTitle) throw new Error('Title cannot be empty.');
  const data = await api<{ item: NoteReminderItem }>('/api/data/notes', {
    method: 'POST',
    body: JSON.stringify({
      kind: input.kind,
      title: cleanTitle,
      content: input.content.trim().slice(0, VALIDATION_LIMITS.NOTE_CONTENT_MAX),
      dueAt: (input.dueAt || '').trim().slice(0, VALIDATION_LIMITS.NOTE_DUE_MAX),
      pinned: Boolean(input.pinned),
    }),
  });
  return data.item.id;
}

export async function updateNote(
  _uid: string,
  noteId: string,
  patch: Partial<{
    kind: NoteKind;
    title: string;
    content: string;
    dueAt: string;
    completed: boolean;
    pinned: boolean;
  }>,
): Promise<void> {
  await api(`/api/data/notes/${encodeURIComponent(noteId)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function deleteNote(_uid: string, noteId: string): Promise<void> {
  await api(`/api/data/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' });
}

export function exportOwnerArchive(
  profile: OwnerProfile,
  memories: MemoryItem[],
  conversations: Conversation[],
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    assistant: profile.assistantName,
    owner: {
      displayName: profile.displayName,
      preferredTitle: profile.preferredTitle,
      primaryLanguage: profile.primaryLanguage,
      ownerBio: profile.ownerBio,
    },
    memories: memories.map((m) => ({
      content: m.content,
      category: m.category,
      importance: m.importance,
      pinned: m.pinned,
      source: m.source,
    })),
    conversations: conversations.map((c) => ({
      id: c.id,
      title: c.title,
      mode: c.mode,
      messageCount: c.messageCount,
      lastMessagePreview: c.lastMessagePreview,
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `jarvis-archive-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
