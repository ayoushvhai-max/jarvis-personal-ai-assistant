import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

/**
 * Zero-dependency persistent JSON store.
 * Data lives in storage/jarvis-db.json (override with JARVIS_DATA_DIR).
 * No Google Cloud, no Firebase, no paid database required.
 */

export interface StoredUser {
  uid: string;
  email: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  isOwner: boolean;
  createdAt: number;
}

export interface StoredSession {
  tokenHash: string;
  uid: string;
  createdAt: number;
  expiresAt: number;
}

export interface StoredProfile {
  uid: string;
  email: string;
  displayName: string;
  preferredTitle: string;
  assistantName: string;
  primaryLanguage: 'auto' | 'en' | 'bn';
  voiceGender: 'male' | 'neutral';
  voiceName: string;
  speakingRate: number;
  ownerBio: string;
  onboardingComplete: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StoredMemory {
  id: string;
  ownerId: string;
  content: string;
  category: string;
  importance: string;
  source: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StoredConversation {
  id: string;
  ownerId: string;
  title: string;
  mode: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredMessage {
  id: string;
  ownerId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  reasoningMode: string;
  citationUrls: string[];
  citationTitles: string[];
  memoryProposal: string;
  createdAt: number;
}

export interface StoredNote {
  id: string;
  ownerId: string;
  kind: string;
  title: string;
  content: string;
  dueAt: string;
  completed: boolean;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StoredMediaItem {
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
  createdAt: number;
}

interface DbShape {
  users: StoredUser[];
  sessions: StoredSession[];
  profiles: StoredProfile[];
  memories: StoredMemory[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  notes: StoredNote[];
  mediaHistory: StoredMediaItem[];
}

const DATA_DIR = process.env.JARVIS_DATA_DIR?.trim()
  ? path.resolve(process.env.JARVIS_DATA_DIR.trim())
  : path.resolve(process.cwd(), 'storage');
const DB_FILE = path.resolve(DATA_DIR, 'jarvis-db.json');

const EMPTY_DB: DbShape = {
  users: [],
  sessions: [],
  profiles: [],
  memories: [],
  conversations: [],
  messages: [],
  notes: [],
  mediaHistory: [],
};

let cache: DbShape | null = null;

/**
 * Optional Postgres persistence (free tiers: Neon, Supabase, Render Postgres).
 * When DATABASE_URL is set, the whole state is stored in one JSONB row so the
 * app survives serverless restarts. Without it, a local JSON file is used.
 */
const DATABASE_URL = process.env.DATABASE_URL?.trim() || '';
let pool: Pool | null = null;
let pgReady = false;
let pgSaveTimer: ReturnType<typeof setTimeout> | null = null;

function getPool(): Pool | null {
  if (!DATABASE_URL) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: DATABASE_URL,
      ssl: DATABASE_URL.includes('localhost') ? undefined : { rejectUnauthorized: false },
      max: 3,
    });
  }
  return pool;
}

export async function initStore(): Promise<void> {
  const p = getPool();
  if (!p) return;
  try {
    await p.query(
      'CREATE TABLE IF NOT EXISTS jarvis_state (id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())',
    );
    const res = await p.query('SELECT data FROM jarvis_state WHERE id = $1', ['main']);
    if (res.rows.length > 0 && res.rows[0].data) {
      const parsed = res.rows[0].data as Partial<DbShape>;
      cache = { ...EMPTY_DB, ...parsed };
      for (const key of Object.keys(EMPTY_DB) as Array<keyof DbShape>) {
        if (!Array.isArray(cache[key])) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (cache as any)[key] = [];
        }
      }
    } else {
      cache = { ...EMPTY_DB };
    }
    pgReady = true;
    console.log('[store] Postgres persistence ready');
  } catch (err) {
    console.error('[store] Postgres init failed, falling back to local file:', err instanceof Error ? err.message : err);
    pgReady = false;
  }
}

function schedulePgSave(): void {
  if (!pgReady) return;
  if (pgSaveTimer) return;
  pgSaveTimer = setTimeout(() => {
    pgSaveTimer = null;
    const p = getPool();
    if (!p || !cache) return;
    void p
      .query(
        'INSERT INTO jarvis_state (id, data, updated_at) VALUES ($1, $2::jsonb, NOW()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()',
        ['main', JSON.stringify(cache)],
      )
      .catch((err) => console.error('[store] Postgres save failed:', err instanceof Error ? err.message : err));
  }, 400);
}

function load(): DbShape {
  if (cache) return cache;
  try {
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as Partial<DbShape>;
      cache = { ...EMPTY_DB, ...parsed };
      for (const key of Object.keys(EMPTY_DB) as Array<keyof DbShape>) {
        if (!Array.isArray(cache[key])) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (cache as any)[key] = [];
        }
      }
      return cache;
    }
  } catch {
    // Corrupt file: start clean but keep a backup copy
    try {
      if (fs.existsSync(DB_FILE)) {
        fs.copyFileSync(DB_FILE, `${DB_FILE}.corrupt-${Date.now()}`);
      }
    } catch {
      // ignore
    }
  }
  cache = { ...EMPTY_DB };
  return cache;
}

function persist(): void {
  if (!cache) return;
  if (pgReady) {
    schedulePgSave();
    return;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = path.resolve(DATA_DIR, `.jarvis-db-${crypto.randomBytes(6).toString('hex')}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[store] persist failed:', err instanceof Error ? err.message : err);
  }
}

export function db(): DbShape {
  return load();
}

export function save(): void {
  persist();
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, useSalt, 64).toString('hex');
  return { hash, salt: useSalt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function findUserByEmail(email: string): StoredUser | undefined {
  const target = email.trim().toLowerCase();
  return db().users.find((u) => u.email.toLowerCase() === target);
}

export function findUserByUid(uid: string): StoredUser | undefined {
  return db().users.find((u) => u.uid === uid);
}

export function createSession(uid: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const sessions = db().sessions.filter((s) => s.expiresAt > now);
  sessions.push({
    tokenHash: hashToken(token),
    uid,
    createdAt: now,
    expiresAt: now + 30 * 24 * 60 * 60 * 1000,
  });
  db().sessions = sessions;
  save();
  return token;
}

export function resolveSession(token: string): StoredUser | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = db().sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    db().sessions = db().sessions.filter((s) => s.tokenHash !== tokenHash);
    save();
    return null;
  }
  return findUserByUid(session.uid) || null;
}

export function destroySession(token: string): void {
  const tokenHash = hashToken(token);
  db().sessions = db().sessions.filter((s) => s.tokenHash !== tokenHash);
  save();
}

export function getProfile(uid: string): StoredProfile | undefined {
  return db().profiles.find((p) => p.uid === uid);
}

export function upsertProfile(uid: string, patch: Partial<StoredProfile>): StoredProfile {
  const list = db().profiles;
  const idx = list.findIndex((p) => p.uid === uid);
  const now = Date.now();
  if (idx === -1) {
    const created: StoredProfile = {
      uid,
      email: patch.email || '',
      displayName: patch.displayName || 'Owner',
      preferredTitle: patch.preferredTitle || 'Sir',
      assistantName: patch.assistantName || 'JARVIS',
      primaryLanguage: patch.primaryLanguage || 'auto',
      voiceGender: patch.voiceGender || 'male',
      voiceName: patch.voiceName || 'Charon',
      speakingRate: patch.speakingRate ?? 1,
      ownerBio: patch.ownerBio || '',
      onboardingComplete: Boolean(patch.onboardingComplete),
      createdAt: now,
      updatedAt: now,
    };
    list.push(created);
    save();
    return created;
  }
  const merged = { ...list[idx], ...patch, uid, updatedAt: now };
  list[idx] = merged;
  save();
  return merged;
}
