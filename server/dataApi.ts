import crypto from 'node:crypto';
import type { Response } from 'express';
import { requireAuth, toAuthenticatedUser, type AuthenticatedRequest } from './auth.ts';
import {
  createSession,
  db,
  destroySession,
  findUserByEmail,
  findUserByUid,
  getProfile,
  hashPassword,
  newId,
  save,
  upsertProfile,
  verifyPassword,
  type StoredConversation,
  type StoredMediaItem,
  type StoredMemory,
  type StoredMessage,
  type StoredNote,
  type StoredUser,
} from './store.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publicUser(user: StoredUser) {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    isOwner: user.isOwner,
  };
}

function readBody(req: AuthenticatedRequest): Record<string, unknown> {
  return (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
}

function str(value: unknown, max = 2000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function bool(value: unknown): boolean {
  return Boolean(value);
}

export function registerAuthRoutes(app: {
  post: (path: string, ...handlers: unknown[]) => void;
  get: (path: string, ...handlers: unknown[]) => void;
}): void {
  app.post('/api/auth/signup', (req: AuthenticatedRequest, res: Response) => {
    const body = readBody(req);
    const email = str(body.email, 256).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const displayName = str(body.displayName, 100) || email.split('@')[0] || 'Owner';

    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (findUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const isFirstUser = db().users.length === 0;
    const user: StoredUser = {
      uid: newId('usr'),
      email,
      displayName,
      passwordHash: hash,
      passwordSalt: salt,
      isOwner: isFirstUser,
      createdAt: Date.now(),
    };
    db().users.push(user);
    save();

    const token = createSession(user.uid);
    res.status(201).json({ token, user: publicUser(user) });
  });

  app.post('/api/auth/login', (req: AuthenticatedRequest, res: Response) => {
    const body = readBody(req);
    const email = str(body.email, 256).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    const user = findUserByEmail(email);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const token = createSession(user.uid);
    res.json({ token, user: publicUser(user) });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      destroySession(authHeader.slice('Bearer '.length).trim());
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    res.json({ user: req.user });
  });
}

export function registerDataRoutes(app: {
  get: (path: string, ...handlers: unknown[]) => void;
  post: (path: string, ...handlers: unknown[]) => void;
  put: (path: string, ...handlers: unknown[]) => void;
  delete: (path: string, ...handlers: unknown[]) => void;
}): void {
  // ---------- Profile ----------
  app.get('/api/data/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const profile = getProfile(uid);
    res.json({ profile: profile || null });
  });

  app.put('/api/data/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const body = readBody(req);
    const existing = getProfile(uid);
    const patch: Record<string, unknown> = {};
    if (typeof body.displayName === 'string') patch.displayName = str(body.displayName, 100) || 'Owner';
    if (typeof body.preferredTitle === 'string') patch.preferredTitle = str(body.preferredTitle, 60) || 'Sir';
    if (typeof body.assistantName === 'string') patch.assistantName = str(body.assistantName, 40) || 'JARVIS';
    if (body.primaryLanguage === 'auto' || body.primaryLanguage === 'en' || body.primaryLanguage === 'bn') {
      patch.primaryLanguage = body.primaryLanguage;
    }
    if (body.voiceGender === 'male' || body.voiceGender === 'neutral') patch.voiceGender = body.voiceGender;
    if (typeof body.voiceName === 'string') patch.voiceName = str(body.voiceName, 20);
    if (typeof body.speakingRate === 'number') {
      patch.speakingRate = Math.min(2, Math.max(0.5, body.speakingRate));
    }
    if (typeof body.ownerBio === 'string') patch.ownerBio = str(body.ownerBio, 1000);
    if (typeof body.onboardingComplete === 'boolean') patch.onboardingComplete = body.onboardingComplete;
    if (typeof body.email === 'string') patch.email = str(body.email, 256);

    const saved = upsertProfile(uid, {
      ...(existing || {}),
      ...patch,
      uid,
    } as never);
    res.json({ profile: saved });
  });

  // ---------- Memories ----------
  app.get('/api/data/memories', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const items = db()
      .memories.filter((m) => m.ownerId === uid)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 100);
    res.json({ items });
  });

  app.post('/api/data/memories', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const body = readBody(req);
    const content = str(body.content, 1000);
    if (!content) {
      res.status(400).json({ error: 'Memory content cannot be empty.' });
      return;
    }
    const now = Date.now();
    const item: StoredMemory = {
      id: newId('mem'),
      ownerId: uid,
      content,
      category: str(body.category, 40) || 'fact',
      importance: str(body.importance, 20) || 'normal',
      source: str(body.source, 40) || 'explicit',
      pinned: bool(body.pinned),
      createdAt: now,
      updatedAt: now,
    };
    db().memories.push(item);
    save();
    res.status(201).json({ item });
  });

  app.put('/api/data/memories/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    const item = db().memories.find((m) => m.id === id && m.ownerId === uid);
    if (!item) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }
    const body = readBody(req);
    if (typeof body.content === 'string') {
      const content = str(body.content, 1000);
      if (!content) {
        res.status(400).json({ error: 'Memory content cannot be empty.' });
        return;
      }
      item.content = content;
    }
    if (typeof body.category === 'string') item.category = str(body.category, 40);
    if (typeof body.importance === 'string') item.importance = str(body.importance, 20);
    if (typeof body.pinned === 'boolean') item.pinned = body.pinned;
    item.updatedAt = Date.now();
    save();
    res.json({ item });
  });

  app.delete('/api/data/memories/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    db().memories = db().memories.filter((m) => !(m.id === id && m.ownerId === uid));
    save();
    res.json({ ok: true });
  });

  // ---------- Conversations ----------
  app.get('/api/data/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const items = db()
      .conversations.filter((c) => c.ownerId === uid)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 50);
    res.json({ items });
  });

  app.post('/api/data/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const body = readBody(req);
    const now = Date.now();
    const item: StoredConversation = {
      id: newId('conv'),
      ownerId: uid,
      title: str(body.title, 160) || 'New Session',
      mode: str(body.mode, 20) || 'general',
      messageCount: 0,
      lastMessagePreview: '',
      createdAt: now,
      updatedAt: now,
    };
    db().conversations.push(item);
    save();
    res.status(201).json({ item });
  });

  app.put('/api/data/conversations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    const item = db().conversations.find((c) => c.id === id && c.ownerId === uid);
    if (!item) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const body = readBody(req);
    if (typeof body.title === 'string') item.title = str(body.title, 160) || 'Untitled';
    if (typeof body.mode === 'string') item.mode = str(body.mode, 20);
    if (typeof body.messageCount === 'number') item.messageCount = Math.max(0, Math.floor(body.messageCount));
    if (typeof body.lastMessagePreview === 'string') item.lastMessagePreview = str(body.lastMessagePreview, 240);
    item.updatedAt = Date.now();
    save();
    res.json({ item });
  });

  app.delete('/api/data/conversations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    db().conversations = db().conversations.filter((c) => !(c.id === id && c.ownerId === uid));
    db().messages = db().messages.filter((m) => !(m.conversationId === id && m.ownerId === uid));
    save();
    res.json({ ok: true });
  });

  // ---------- Messages ----------
  app.get('/api/data/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const convId = String(req.params.id || '');
    const items = db()
      .messages.filter((m) => m.ownerId === uid && m.conversationId === convId)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-150);
    res.json({ items });
  });

  app.post('/api/data/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const convId = String(req.params.id || '');
    const body = readBody(req);
    const content = str(body.content, 24000) || '...';
    const citations = Array.isArray(body.citations) ? body.citations : [];
    const citationUrls = citations
      .map((c) => str((c as Record<string, unknown>)?.url, 512))
      .filter(Boolean)
      .slice(0, 15);
    const citationTitles = citations
      .map((c) => str((c as Record<string, unknown>)?.title, 200))
      .slice(0, 15);

    const now = Date.now();
    const item: StoredMessage = {
      id: newId('msg'),
      ownerId: uid,
      conversationId: convId,
      role: body.role === 'assistant' ? 'assistant' : 'user',
      content,
      language: str(body.language, 16) || 'en',
      reasoningMode: str(body.reasoningMode, 20) || 'balanced',
      citationUrls,
      citationTitles,
      memoryProposal: str(body.memoryProposal, 500),
      createdAt: now,
    };
    db().messages.push(item);

    const conv = db().conversations.find((c) => c.id === convId && c.ownerId === uid);
    if (conv) {
      conv.messageCount = num(body.nextMessageCount, conv.messageCount + 1);
      conv.lastMessagePreview = content.replace(/\s+/g, ' ').slice(0, 240);
      conv.updatedAt = now;
    }
    save();
    res.status(201).json({ item });
  });

  app.put('/api/data/messages/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    const item = db().messages.find((m) => m.id === id && m.ownerId === uid);
    if (!item) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const body = readBody(req);
    if (typeof body.memoryProposal === 'string') item.memoryProposal = str(body.memoryProposal, 500);
    save();
    res.json({ item });
  });

  // ---------- Notes ----------
  app.get('/api/data/notes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const items = db()
      .notes.filter((n) => n.ownerId === uid)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
      .slice(0, 120);
    res.json({ items });
  });

  app.post('/api/data/notes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const body = readBody(req);
    const title = str(body.title, 160);
    if (!title) {
      res.status(400).json({ error: 'Title cannot be empty.' });
      return;
    }
    const now = Date.now();
    const item: StoredNote = {
      id: newId('note'),
      ownerId: uid,
      kind: body.kind === 'reminder' ? 'reminder' : 'note',
      title,
      content: str(body.content, 4000),
      dueAt: str(body.dueAt, 64),
      completed: false,
      pinned: bool(body.pinned),
      createdAt: now,
      updatedAt: now,
    };
    db().notes.push(item);
    save();
    res.status(201).json({ item });
  });

  app.put('/api/data/notes/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    const item = db().notes.find((n) => n.id === id && n.ownerId === uid);
    if (!item) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    const body = readBody(req);
    if (typeof body.kind === 'string') item.kind = body.kind === 'reminder' ? 'reminder' : 'note';
    if (typeof body.title === 'string') {
      const title = str(body.title, 160);
      if (!title) {
        res.status(400).json({ error: 'Title cannot be empty.' });
        return;
      }
      item.title = title;
    }
    if (typeof body.content === 'string') item.content = str(body.content, 4000);
    if (typeof body.dueAt === 'string') item.dueAt = str(body.dueAt, 64);
    if (typeof body.completed === 'boolean') item.completed = body.completed;
    if (typeof body.pinned === 'boolean') item.pinned = body.pinned;
    item.updatedAt = Date.now();
    save();
    res.json({ item });
  });

  app.delete('/api/data/notes/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    db().notes = db().notes.filter((n) => !(n.id === id && n.ownerId === uid));
    save();
    res.json({ ok: true });
  });

  // ---------- Media history ----------
  app.get('/api/data/media', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const items = db()
      .mediaHistory.filter((m) => m.ownerId === uid)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 60);
    res.json({ items });
  });

  app.post('/api/data/media', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const body = readBody(req);
    const item: StoredMediaItem = {
      id: newId('media'),
      ownerId: uid,
      type: body.type === 'video' ? 'video' : 'image',
      prompt: str(body.prompt, 2000),
      style: str(body.style, 40),
      aspectRatio: str(body.aspectRatio, 16),
      resolution: str(body.resolution, 16),
      duration: str(body.duration, 16),
      modelUsed: str(body.modelUsed, 80),
      mimeType: str(body.mimeType, 64),
      mediaFileId: str(body.mediaFileId, 128),
      sizeBytes: Math.max(0, Math.floor(num(body.sizeBytes, 0))),
      createdAt: Date.now(),
    };
    db().mediaHistory.push(item);
    save();
    res.status(201).json({ item });
  });

  app.delete('/api/data/media/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const id = String(req.params.id || '');
    db().mediaHistory = db().mediaHistory.filter((m) => !(m.id === id && m.ownerId === uid));
    save();
    res.json({ ok: true });
  });
}

export function getOwnerUid(): string | null {
  const owner = db().users.find((u) => u.isOwner);
  return owner ? owner.uid : null;
}

export function ownerEmail(): string {
  const owner = db().users.find((u) => u.isOwner);
  return owner ? owner.email : '';
}

export function randomToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

export { toAuthenticatedUser, findUserByUid };
