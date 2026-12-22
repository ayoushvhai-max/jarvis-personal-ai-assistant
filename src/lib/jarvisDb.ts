import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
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

function generateId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

function toMillis(ts: unknown): number {
  if (!ts || typeof ts !== 'object') return Date.now();
  const maybe = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
  if (typeof maybe.toMillis === 'function') return maybe.toMillis();
  if (typeof maybe.seconds === 'number') {
    return maybe.seconds * 1000 + Math.floor((maybe.nanoseconds || 0) / 1_000_000);
  }
  return Date.now();
}

export async function fetchOwnerProfile(uid: string): Promise<OwnerProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as OwnerProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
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
  const path = `users/${uid}`;
  const payload = {
    uid,
    email: (email || 'owner@jarvis.local').slice(0, 256),
    displayName: input.displayName.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || 'Owner',
    preferredTitle:
      input.preferredTitle.trim().slice(0, VALIDATION_LIMITS.PREFERRED_TITLE_MAX) || 'Sir',
    assistantName:
      input.assistantName.trim().slice(0, VALIDATION_LIMITS.ASSISTANT_NAME_MAX) || 'JARVIS',
    primaryLanguage: input.primaryLanguage,
    voiceGender: input.voiceGender,
    voiceName: input.voiceName,
    speakingRate: Math.min(2, Math.max(0.5, Number(input.speakingRate) || 1)),
    ownerBio: input.ownerBio.trim().slice(0, VALIDATION_LIMITS.OWNER_BIO_MAX),
    onboardingComplete: Boolean(input.onboardingComplete),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid), payload);
    return payload as OwnerProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOwnerProfile(
  uid: string,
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
  const path = `users/${uid}`;
  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.email !== undefined) sanitized.email = patch.email.trim().slice(0, 256);
  if (patch.displayName !== undefined) {
    sanitized.displayName =
      patch.displayName.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || 'Owner';
  }
  if (patch.preferredTitle !== undefined) {
    sanitized.preferredTitle =
      patch.preferredTitle.trim().slice(0, VALIDATION_LIMITS.PREFERRED_TITLE_MAX) || 'Sir';
  }
  if (patch.assistantName !== undefined) {
    sanitized.assistantName =
      patch.assistantName.trim().slice(0, VALIDATION_LIMITS.ASSISTANT_NAME_MAX) || 'JARVIS';
  }
  if (patch.primaryLanguage !== undefined) sanitized.primaryLanguage = patch.primaryLanguage;
  if (patch.voiceGender !== undefined) sanitized.voiceGender = patch.voiceGender;
  if (patch.voiceName !== undefined) sanitized.voiceName = patch.voiceName;
  if (patch.speakingRate !== undefined) {
    sanitized.speakingRate = Math.min(2, Math.max(0.5, Number(patch.speakingRate) || 1));
  }
  if (patch.ownerBio !== undefined) {
    sanitized.ownerBio = patch.ownerBio.trim().slice(0, VALIDATION_LIMITS.OWNER_BIO_MAX);
  }
  if (patch.onboardingComplete !== undefined) {
    sanitized.onboardingComplete = Boolean(patch.onboardingComplete);
  }

  try {
    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeMemories(
  uid: string,
  onData: (items: MemoryItem[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/memories`;
  const q = query(
    collection(db, 'users', uid, 'memories'),
    where('ownerId', '==', uid),
    limit(100),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MemoryItem, 'id'>),
        }))
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createMemory(
  uid: string,
  input: {
    content: string;
    category: MemoryCategory;
    importance: MemoryImportance;
    source: MemorySource;
    pinned?: boolean;
  },
): Promise<string> {
  const memoryId = generateId('mem');
  const path = `users/${uid}/memories/${memoryId}`;
  const trimmed = input.content.trim().slice(0, VALIDATION_LIMITS.MEMORY_CONTENT_MAX);
  if (!trimmed) {
    throw new Error('Memory content cannot be empty.');
  }

  try {
    await setDoc(doc(db, 'users', uid, 'memories', memoryId), {
      ownerId: uid,
      content: trimmed,
      category: input.category,
      importance: input.importance,
      source: input.source,
      pinned: Boolean(input.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return memoryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemory(
  uid: string,
  memoryId: string,
  patch: Partial<{
    content: string;
    category: MemoryCategory;
    importance: MemoryImportance;
    pinned: boolean;
  }>,
): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.content !== undefined) {
    const trimmed = patch.content.trim().slice(0, VALIDATION_LIMITS.MEMORY_CONTENT_MAX);
    if (!trimmed) throw new Error('Memory content cannot be empty.');
    sanitized.content = trimmed;
  }
  if (patch.category !== undefined) sanitized.category = patch.category;
  if (patch.importance !== undefined) sanitized.importance = patch.importance;
  if (patch.pinned !== undefined) sanitized.pinned = Boolean(patch.pinned);

  try {
    await updateDoc(doc(db, 'users', uid, 'memories', memoryId), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemory(uid: string, memoryId: string): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeConversations(
  uid: string,
  onData: (items: Conversation[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/conversations`;
  const q = query(
    collection(db, 'users', uid, 'conversations'),
    where('ownerId', '==', uid),
    limit(50),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Conversation, 'id'>),
        }))
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createConversation(
  uid: string,
  title: string,
  mode: AssistantMode,
): Promise<string> {
  const convId = generateId('conv');
  const path = `users/${uid}/conversations/${convId}`;
  const cleanTitle = title.trim().slice(0, VALIDATION_LIMITS.CONVERSATION_TITLE_MAX) || 'New Session';

  try {
    await setDoc(doc(db, 'users', uid, 'conversations', convId), {
      ownerId: uid,
      title: cleanTitle,
      mode,
      messageCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return convId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameConversation(
  uid: string,
  convId: string,
  title: string,
  mode: AssistantMode,
): Promise<void> {
  const path = `users/${uid}/conversations/${convId}`;
  const cleanTitle = title.trim().slice(0, VALIDATION_LIMITS.CONVERSATION_TITLE_MAX) || 'Untitled';
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', convId), {
      title: cleanTitle,
      mode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteConversation(uid: string, convId: string): Promise<void> {
  const convPath = `users/${uid}/conversations/${convId}`;
  try {
    const msgsQuery = query(
      collection(db, 'users', uid, 'conversations', convId, 'messages'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const msgsSnap = await getDocs(msgsQuery);
    if (!msgsSnap.empty) {
      const batch = writeBatch(db);
      msgsSnap.docs.forEach((mDoc) => {
        batch.delete(mDoc.ref);
      });
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'conversations', convId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, convPath);
  }
}

export function subscribeMessages(
  uid: string,
  convId: string,
  onData: (items: ChatMessage[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/conversations/${convId}/messages`;
  const q = query(
    collection(db, 'users', uid, 'conversations', convId, 'messages'),
    where('ownerId', '==', uid),
    limit(150),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }))
        .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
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
  const msgId = generateId('msg');
  const msgPath = `users/${params.uid}/conversations/${params.conversationId}/messages/${msgId}`;
  const cleanContent =
    params.content.trim().slice(0, VALIDATION_LIMITS.MESSAGE_CONTENT_MAX) || '...';
  const cleanCitations = (params.citations || []).slice(0, VALIDATION_LIMITS.CITATIONS_MAX);
  const citationUrls = cleanCitations.map((c) =>
    c.url.slice(0, VALIDATION_LIMITS.CITATION_URL_MAX),
  );
  const citationTitles = cleanCitations.map((c) =>
    (c.title || c.url).slice(0, VALIDATION_LIMITS.CITATION_TITLE_MAX),
  );
  const cleanProposal = (params.memoryProposal || '')
    .trim()
    .slice(0, VALIDATION_LIMITS.MEMORY_PROPOSAL_MAX);

  try {
    await setDoc(
      doc(db, 'users', params.uid, 'conversations', params.conversationId, 'messages', msgId),
      {
        ownerId: params.uid,
        conversationId: params.conversationId,
        role: params.role,
        content: cleanContent,
        language: params.language.slice(0, 16) || 'en',
        reasoningMode: params.reasoningMode,
        citationUrls,
        citationTitles,
        memoryProposal: cleanProposal,
        createdAt: serverTimestamp(),
      },
    );

    await updateDoc(doc(db, 'users', params.uid, 'conversations', params.conversationId), {
      messageCount: params.nextMessageCount,
      lastMessagePreview: cleanContent.replace(/\s+/g, ' ').slice(0, VALIDATION_LIMITS.MESSAGE_PREVIEW_MAX),
      updatedAt: serverTimestamp(),
    });

    return msgId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }
}

export async function clearMessageMemoryProposal(
  uid: string,
  conversationId: string,
  messageId: string,
): Promise<void> {
  const path = `users/${uid}/conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'conversations', conversationId, 'messages', messageId),
      { memoryProposal: '' },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeMediaHistory(
  uid: string,
  onData: (items: MediaHistoryItem[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/mediaHistory`;
  const q = query(
    collection(db, 'users', uid, 'mediaHistory'),
    where('ownerId', '==', uid),
    limit(60),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MediaHistoryItem, 'id'>),
        }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function saveMediaHistoryItem(
  uid: string,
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
  const docId = generateId('media');
  const path = `users/${uid}/mediaHistory/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'mediaHistory', docId), {
      ownerId: uid,
      type: input.type,
      prompt: input.prompt.trim().slice(0, VALIDATION_LIMITS.MEDIA_PROMPT_MAX),
      style: input.style.slice(0, 40),
      aspectRatio: input.aspectRatio.slice(0, 16),
      resolution: input.resolution.slice(0, 16),
      duration: input.duration.slice(0, 16),
      modelUsed: input.modelUsed.slice(0, 80),
      mimeType: input.mimeType.slice(0, 64),
      mediaFileId: input.mediaFileId.slice(0, 128),
      sizeBytes: Math.max(0, Math.floor(input.sizeBytes)),
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMediaHistoryItem(uid: string, mediaId: string): Promise<void> {
  const path = `users/${uid}/mediaHistory/${mediaId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mediaHistory', mediaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeNotes(
  uid: string,
  onData: (items: NoteReminderItem[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/notes`;
  const q = query(collection(db, 'users', uid, 'notes'), where('ownerId', '==', uid), limit(120));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<NoteReminderItem, 'id'>),
        }))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createNote(
  uid: string,
  input: {
    kind: NoteKind;
    title: string;
    content: string;
    dueAt?: string;
    pinned?: boolean;
  },
): Promise<string> {
  const noteId = generateId('note');
  const path = `users/${uid}/notes/${noteId}`;
  const cleanTitle = input.title.trim().slice(0, VALIDATION_LIMITS.NOTE_TITLE_MAX);
  if (!cleanTitle) {
    throw new Error('Title cannot be empty.');
  }
  const cleanContent = input.content.trim().slice(0, VALIDATION_LIMITS.NOTE_CONTENT_MAX);
  const cleanDue = (input.dueAt || '').trim().slice(0, VALIDATION_LIMITS.NOTE_DUE_MAX);

  try {
    await setDoc(doc(db, 'users', uid, 'notes', noteId), {
      ownerId: uid,
      kind: input.kind,
      title: cleanTitle,
      content: cleanContent,
      dueAt: cleanDue,
      completed: false,
      pinned: Boolean(input.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return noteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateNote(
  uid: string,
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
  const path = `users/${uid}/notes/${noteId}`;
  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.kind !== undefined) sanitized.kind = patch.kind;
  if (patch.title !== undefined) {
    const cleanTitle = patch.title.trim().slice(0, VALIDATION_LIMITS.NOTE_TITLE_MAX);
    if (!cleanTitle) throw new Error('Title cannot be empty.');
    sanitized.title = cleanTitle;
  }
  if (patch.content !== undefined) {
    sanitized.content = patch.content.trim().slice(0, VALIDATION_LIMITS.NOTE_CONTENT_MAX);
  }
  if (patch.dueAt !== undefined) {
    sanitized.dueAt = patch.dueAt.trim().slice(0, VALIDATION_LIMITS.NOTE_DUE_MAX);
  }
  if (patch.completed !== undefined) sanitized.completed = Boolean(patch.completed);
  if (patch.pinned !== undefined) sanitized.pinned = Boolean(patch.pinned);

  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNote(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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
