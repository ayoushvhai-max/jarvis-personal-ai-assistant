import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

http.globalAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: 32,
  maxFreeSockets: 12,
});

https.globalAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: 64,
  maxFreeSockets: 20,
});

export type ReasoningMode = 'quick' | 'balanced' | 'deep';
export type AssistantMode = 'general' | 'coding' | 'research' | 'translate' | 'voice';
export type VoiceChoice = 'Charon' | 'Fenrir' | 'Puck' | 'Kore' | 'Zephyr';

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

export interface OwnerContext {
  displayName: string;
  preferredTitle: string;
  assistantName: string;
  primaryLanguage: 'auto' | 'en' | 'bn';
  ownerBio: string;
}

export interface MemoryContextItem {
  content: string;
  category: string;
  importance: string;
  pinned: boolean;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatAttachment {
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
}

export interface NoteProposalPayload {
  kind: 'note' | 'reminder';
  title: string;
  content: string;
  dueAt: string;
}

export interface ChatRequestPayload {
  message: string;
  history: ChatTurn[];
  attachments?: ChatAttachment[];
  profile: OwnerContext;
  memories: MemoryContextItem[];
  reasoningMode: ReasoningMode;
  mode: AssistantMode;
  webSearch: boolean;
  providerId: 'gemini' | 'compatible';
  preferredFastModel?: string;
  preferredDeepModel?: string;
}

export interface CitationItem {
  url: string;
  title: string;
}

export interface ChatResponsePayload {
  reply: string;
  language: 'en' | 'bn' | 'mixed';
  citations: CitationItem[];
  memoryProposal: string;
  noteProposal?: NoteProposalPayload | null;
  providerUsed: string;
  modelUsed: string;
  fallbackUsed?: boolean;
}

export type StreamChatEvent =
  | { type: 'meta'; modelUsed: string; providerUsed: string }
  | { type: 'status'; message: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; payload: ChatResponsePayload }
  | { type: 'error'; error: string };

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
  supportsStreaming: boolean;
  models?: ModelStatusEntry[];
}

export interface GeneratedImageResult {
  mediaFileId: string;
  imageBase64: string;
  mimeType: string;
  sizeBytes: number;
  modelUsed: string;
  style: ImageStyle;
  aspectRatio: ImageAspectRatio;
  resolution: string;
}

export interface VideoJobRecord {
  jobId: string;
  uid: string;
  status: 'queued' | 'generating' | 'downloading' | 'completed' | 'failed';
  progressMessage: string;
  startedAt: number;
  updatedAt: number;
  error?: string;
  result?: {
    mediaFileId: string;
    mimeType: string;
    sizeBytes: number;
    modelUsed: string;
    aspectRatio: VideoAspectRatio;
    duration: VideoDuration;
    resolution: VideoResolution;
    prompt: string;
  };
}

const STORAGE_ROOT = path.resolve(process.cwd(), 'storage', 'media');

function ensureUserMediaDir(uid: string): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Invalid owner identifier.');
  }
  const userDir = path.resolve(STORAGE_ROOT, uid);
  if (!userDir.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  fs.mkdirSync(userDir, { recursive: true });
  return userDir;
}

function saveMediaBuffer(uid: string, mediaFileId: string, ext: string, buffer: Buffer): void {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(mediaFileId)) {
    throw new Error('Invalid media file identifier.');
  }
  const userDir = ensureUserMediaDir(uid);
  const filePath = path.resolve(userDir, `${mediaFileId}.${ext}`);
  if (!filePath.startsWith(userDir + path.sep)) {
    throw new Error('Invalid media file path.');
  }
  fs.writeFileSync(filePath, buffer);
}

export function resolveUserMediaFile(
  uid: string,
  mediaFileId: string,
): { filePath: string; mimeType: string; filename: string } | null {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid) || !/^[a-zA-Z0-9_-]{1,128}$/.test(mediaFileId)) {
    return null;
  }
  const userDir = path.resolve(STORAGE_ROOT, uid);
  if (!userDir.startsWith(STORAGE_ROOT + path.sep) || !fs.existsSync(userDir)) {
    return null;
  }

  const candidates: Array<{ ext: string; mime: string }> = [
    { ext: 'png', mime: 'image/png' },
    { ext: 'jpg', mime: 'image/jpeg' },
    { ext: 'webp', mime: 'image/webp' },
    { ext: 'mp4', mime: 'video/mp4' },
  ];

  for (const c of candidates) {
    const target = path.resolve(userDir, `${mediaFileId}.${c.ext}`);
    if (target.startsWith(userDir + path.sep) && fs.existsSync(target) && fs.statSync(target).isFile()) {
      return {
        filePath: target,
        mimeType: c.mime,
        filename: `jarvis-${mediaFileId}.${c.ext}`,
      };
    }
  }
  return null;
}

function getGeminiApiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() || '';
}

// Connection-reusing cached client instances keyed by API key
let cachedKey = '';
let cachedStandardClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;
let cachedMediaClient: GoogleGenAI | null = null;

function refreshClientsIfNeeded(): void {
  const key = getGeminiApiKey();
  if (!key) {
    cachedKey = '';
    cachedStandardClient = null;
    cachedAudioClient = null;
    cachedMediaClient = null;
    return;
  }
  if (key !== cachedKey) {
    cachedKey = key;
    cachedStandardClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { timeout: 18_000, headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedAudioClient = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { timeout: 25_000, headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedMediaClient = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { timeout: 300_000, headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
}

export function warmAiConnections(): void {
  refreshClientsIfNeeded();
  if (getGeminiApiKey()) {
    void fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'HEAD',
    }).catch(() => {});
  }
}

function getStandardAiClient(): GoogleGenAI | null {
  refreshClientsIfNeeded();
  return cachedStandardClient;
}

function getAudioAiClient(): GoogleGenAI | null {
  refreshClientsIfNeeded();
  return cachedAudioClient;
}

function getMediaBetaAiClient(): GoogleGenAI | null {
  refreshClientsIfNeeded();
  return cachedMediaClient;
}

const DEFAULT_FAST_MODEL = process.env.JARVIS_FAST_MODEL?.trim() || 'gemini-3.5-flash-lite';
const DEFAULT_DEEP_MODEL = process.env.JARVIS_DEEP_MODEL?.trim() || 'gemini-4-hydrogen';

const ALLOWED_FAST_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;
const ALLOWED_DEEP_MODELS = ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-helium'] as const;

let availabilityCache: { checkedAt: number; keyHash: string; models: ModelStatusEntry[] } | null = null;

export async function getConfiguredProviders(forceCheck = false): Promise<ProviderSummary[]> {
  const compatibleUrl = process.env.AI_COMPATIBLE_BASE_URL?.trim() || '';
  const compatibleKey = process.env.AI_COMPATIBLE_API_KEY?.trim() || '';
  const compatibleModel = process.env.AI_COMPATIBLE_MODEL?.trim() || 'custom-compatible-model';

  const key = getGeminiApiKey();
  const hasKey = Boolean(key);
  const keyHash = key ? crypto.createHash('sha256').update(key).digest('hex').slice(0, 12) : '';

  const baseCatalog: ModelStatusEntry[] = [
    {
      id: 'gemini-helium',
      label: 'Gemini Helium (Fast Flash)',
      role: 'Low-latency conversation & quick tasks',
      tier: 'free-capable',
      available: hasKey,
      note: hasKey ? 'Ready for instant streaming' : 'Requires server GEMINI_API_KEY',
    },
    {
      id: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash Lite',
      role: 'Ultra-lightweight rapid replies',
      tier: 'free-capable',
      available: hasKey,
      note: hasKey ? 'Ready for lightweight fast chat' : 'Requires server GEMINI_API_KEY',
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen',
      role: 'Balanced & deep analytical reasoning',
      tier: 'free-capable',
      available: hasKey,
      note: hasKey ? 'Ready for complex reasoning' : 'Requires server GEMINI_API_KEY',
    },
    {
      id: 'gemini-4-neon',
      label: 'Gemini 4 Neon',
      role: 'Advanced coding, STEM & complex synthesis',
      tier: 'paid-tier',
      available: hasKey,
      note: 'Requires billing-enabled API key; auto-falls back if unavailable',
    },
    {
      id: 'gemini-3.1-flash-lite-image',
      label: 'Gemini Flash Image',
      role: '1K visual generation',
      tier: 'paid-tier',
      available: hasKey,
      note: 'Paid API tier required for image generation',
    },
    {
      id: 'gemini-nano-banana-3',
      label: 'Nano Banana 3 (HD)',
      role: '2K high-definition image generation',
      tier: 'paid-tier',
      available: hasKey,
      note: 'Paid API tier required for 2K images',
    },
    {
      id: 'gemini-omni-1.2-flash',
      label: 'Gemini Omni 1.2 Flash',
      role: 'Text-to-video & image-to-video MP4 rendering',
      tier: 'paid-tier',
      available: hasKey,
      note: 'Paid API tier required for video generation',
    },
  ];

  // Live lightweight availability probe cached for 60s when requested
  if (hasKey && (forceCheck || !availabilityCache || availabilityCache.keyHash !== keyHash || Date.now() - availabilityCache.checkedAt > 60_000)) {
    const client = getStandardAiClient();
    if (client && forceCheck) {
      try {
        await client.interactions.create({
          model: DEFAULT_FAST_MODEL,
          input: 'ping',
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        const targetEntry = baseCatalog.find((entry) => entry.id === DEFAULT_FAST_MODEL);
        if (targetEntry && (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED'))) {
          targetEntry.available = false;
          targetEntry.note = 'Server key rejected or unauthorized';
        } else if (targetEntry && msg.includes('RESOURCE_EXHAUSTED')) {
          targetEntry.note = 'Rate limit reached; retry shortly';
        }
      }
    }
    availabilityCache = {
      checkedAt: Date.now(),
      keyHash,
      models: baseCatalog,
    };
  }

  return [
    {
      id: 'gemini',
      name: 'Google Gemini Neural Engine',
      modelLabel: `${DEFAULT_FAST_MODEL} (Fast) · ${DEFAULT_DEEP_MODEL} (Reasoning)`,
      configured: hasKey,
      supportsWebSearch: true,
      supportsVoice: true,
      supportsStreaming: true,
      models: availabilityCache?.models ?? baseCatalog,
    },
    {
      id: 'compatible',
      name: 'Compatible External Engine',
      modelLabel: compatibleModel,
      configured: Boolean(compatibleUrl && compatibleKey),
      supportsWebSearch: false,
      supportsVoice: false,
      supportsStreaming: true,
    },
  ];
}

const BANGLISH_MARKERS =
  /\b(kemon|acho|achen|ami|tumi|apni|amr|amar|tmr|tomar|ki|korcho|koro|korbo|korchi|korte|bhalo|valo|ekta|hobe|hobena|bolen|bolo|chai|kothay|keno|kivabe|dhonnobad|shukriya|banao|banaw|chobi|asche|parbo|parba|lagbe|lagche|accha|thik|ache|nai|na|jabo|khaw|khaicho|dekho|shuno|bujhte|parchi|parchina|bangla|banglish)\b/i;

export function detectLanguage(text: string): 'en' | 'bn' | 'mixed' {
  const banglaChars = (text.match(/[\u0980-\u09FF]/g) || []).length;
  const latinChars = (text.match(/[A-Za-z]/g) || []).length;
  if (banglaChars > 0 && latinChars > 10 && banglaChars < latinChars) {
    return 'mixed';
  }
  if (banglaChars > 0) {
    return 'bn';
  }
  if (BANGLISH_MARKERS.test(text)) {
    return 'mixed';
  }
  return 'en';
}

export function evaluateMathExpression(expr: string): number {
  const cleaned = expr.replace(/\s+/g, '');
  if (!/^[0-9+\-*/().%^]+$/.test(cleaned)) {
    throw new Error('Expression contains unsupported characters. Use numbers and + - * / ^ ( ).');
  }
  let pos = 0;

  function peek(): string {
    return cleaned[pos] ?? '';
  }

  function consume(): string {
    const ch = cleaned[pos] ?? '';
    pos += 1;
    return ch;
  }

  function parseExpression(): number {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const rhs = parsePower();
      if (op === '*') val *= rhs;
      else if (op === '/') {
        if (rhs === 0) throw new Error('Division by zero.');
        val /= rhs;
      } else {
        if (rhs === 0) throw new Error('Modulo by zero.');
        val %= rhs;
      }
    }
    return val;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === '(') {
      consume();
      const inner = parseExpression();
      if (consume() !== ')') {
        throw new Error('Unmatched parenthesis.');
      }
      return inner;
    }
    const start = pos;
    while (/[0-9.]/.test(peek())) {
      consume();
    }
    if (pos === start) {
      throw new Error('Expected number.');
    }
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) {
      throw new Error('Invalid number.');
    }
    return num;
  }

  const result = parseExpression();
  if (pos !== cleaned.length) {
    throw new Error('Unexpected trailing input.');
  }
  return result;
}

interface RequestComplexity {
  isSimple: boolean;
  needsMath: boolean;
  needsTime: boolean;
  needsMemory: boolean;
  needsNote: boolean;
  needsSearch: boolean;
}

function classifyRequestComplexity(payload: ChatRequestPayload): RequestComplexity {
  const text = payload.message.trim();
  const hasAttachments = (payload.attachments?.length ?? 0) > 0;

  const needsSearch = Boolean(payload.webSearch || payload.mode === 'research');
  const needsMath =
    /[0-9]\s*[+\-*/^%]\s*[0-9]/.test(text) ||
    /\b(calculate|compute|math|equation|percent|percentage|sum|multiply|divide|sqrt|koto|hisab|হিসাব)\b/i.test(
      text,
    );
  const needsTime =
    /\b(what time|current time|what date|current date|today'?s date|what day is|time is it|koyta baje|koto baje|ajker tarikh|somoy koto|কয়টা বাজে|আজকের তারিখ|এখন কয়টা)\b/i.test(
      text,
    );
  const needsMemory =
    /\b(remember|memorize|don't forget|forget that|my name is|i prefer|call me|mone rakh|mone rekho|মনে রাখ|মনে রেখো)\b/i.test(
      text,
    );
  const needsNote =
    /\b(save (?:a )?note|add (?:a )?note|create (?:a )?(?:note|reminder)|remind me|set (?:a )?(?:reminder|alarm)|মনে করিয়ে|নোট রাখ|রিমাইন্ডার)\b/i.test(
      text,
    );

  const hasCodeIndicators =
    payload.mode === 'coding' ||
    /```|\b(function|const|let|class|import|export|async|await|typescript|python|react|sql|bug|error|stack)\b/i.test(
      text,
    );

  const isSimple =
    payload.reasoningMode !== 'deep' &&
    !hasAttachments &&
    !needsSearch &&
    !hasCodeIndicators &&
    text.length <= 280;

  return {
    isSimple,
    needsMath,
    needsTime,
    needsMemory,
    needsNote,
    needsSearch,
  };
}

function buildSystemInstruction(
  profile: OwnerContext,
  memories: MemoryContextItem[],
  mode: AssistantMode,
  complexity: RequestComplexity,
  historyTranscript?: string,
): string {
  const assistantName = profile.assistantName || 'JARVIS';
  const ownerName = profile.displayName || 'Ayoush Hasan Ratul';
  const title = profile.preferredTitle || ownerName;

  const memoryLimit = complexity.isSimple ? 5 : 12;
  const sortedMemories = [...memories]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    .slice(0, memoryLimit);

  const memoryBlock =
    sortedMemories.length > 0
      ? sortedMemories.map((m) => `- ${m.content.slice(0, 180)}`).join('\n')
      : '';

  const lengthRule =
    mode === 'voice' || complexity.isSimple
      ? 'Keep answers concise and direct (1-3 crisp sentences, plain spoken phrasing) unless the owner asks for detail, steps, or code.'
      : 'Be concise by default without filler; match the owner requested depth.';

  const modeDirective: Record<AssistantMode, string> = {
    general: 'Clear, accurate personal assistance.',
    coding: 'Clean production code and brief technical reasoning.',
    research: 'Synthesize verified facts with concise citations.',
    translate: 'Natural Bangla <-> English translation.',
    voice: 'Natural spoken brevity; avoid long markdown lists unless asked.',
  };

  const languageDirective =
    profile.primaryLanguage === 'bn'
      ? 'Reply in Bangla unless English is requested.'
      : profile.primaryLanguage === 'en'
        ? 'Reply in English unless Bangla/Banglish is used.'
        : 'Reply naturally in the user language (English, Bangla বাংলা, or Banglish).';

  const toolHints: string[] = [];
  if (complexity.needsMath) toolHints.push('Use calculate_math for arithmetic.');
  if (complexity.needsTime) toolHints.push('Use get_current_datetime for live time/date.');
  if (complexity.needsMemory) toolHints.push('Use propose_memory for lasting new owner facts.');
  if (complexity.needsNote) toolHints.push('Use propose_note_or_reminder to save notes/reminders.');

  return [
    `You are ${assistantName} (created by Ayoush Hasan Ratul), personal AI for ${ownerName} ("${title}"). Never claim third-party ownership.`,
    `${languageDirective} ${lengthRule} Mode(${mode}): ${modeDirective[mode]}`,
    profile.ownerBio && !complexity.isSimple ? `Owner: ${profile.ownerBio.slice(0, 400)}` : '',
    memoryBlock ? `Memory:\n${memoryBlock}` : '',
    historyTranscript ? `Context:\n${historyTranscript}` : '',
    toolHints.length > 0 ? `Tools: ${toolHints.join(' ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function resolveModelChain(
  reasoningMode: ReasoningMode,
  _isSimple: boolean,
  preferredFastModel?: string,
  preferredDeepModel?: string,
): Array<{ model: string; thinking_level: 'minimal' | 'low' | 'medium' | 'high'; label: string }> {
  const fastModel = ALLOWED_FAST_MODELS.includes(
    preferredFastModel as (typeof ALLOWED_FAST_MODELS)[number],
  )
    ? (preferredFastModel as string)
    : DEFAULT_FAST_MODEL;

  const deepModel = ALLOWED_DEEP_MODELS.includes(
    preferredDeepModel as (typeof ALLOWED_DEEP_MODELS)[number],
  )
    ? (preferredDeepModel as string)
    : DEFAULT_DEEP_MODEL;

  if (reasoningMode === 'deep') {
    const chain: Array<{
      model: string;
      thinking_level: 'minimal' | 'low' | 'medium' | 'high';
      label: string;
    }> = [
      {
        model: deepModel,
        thinking_level: deepModel === 'gemini-helium' ? 'medium' : 'high',
        label: `Deep Reasoning (${deepModel})`,
      },
    ];
    if (deepModel !== 'gemini-4-hydrogen') {
      chain.push({
        model: 'gemini-4-hydrogen',
        thinking_level: 'high',
        label: 'Deep Fallback (gemini-4-hydrogen)',
      });
    }
    chain.push({
      model: 'gemini-3.5-flash-lite',
      thinking_level: 'low',
      label: 'Fast Fallback (gemini-3.5-flash-lite)',
    });
    return chain;
  }

  // Quick and Balanced modes route to sub-second minimal-thinking Flash-Lite first
  const chain: Array<{
    model: string;
    thinking_level: 'minimal' | 'low' | 'medium' | 'high';
    label: string;
  }> = [
    {
      model: fastModel,
      thinking_level: 'minimal',
      label: reasoningMode === 'quick' ? `Fast (${fastModel})` : `Balanced Fast (${fastModel})`,
    },
  ];
  if (fastModel !== 'gemini-3.5-flash-lite') {
    chain.push({
      model: 'gemini-3.5-flash-lite',
      thinking_level: 'minimal',
      label: 'Ultra-Fast Fallback (gemini-3.5-flash-lite)',
    });
  }
  chain.push({
    model: 'gemini-4-hydrogen',
    thinking_level: 'low',
    label: 'Reliable Fallback (gemini-4-hydrogen)',
  });
  return chain;
}

function isSafeExternalBaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function runCompatibleProviderStream(
  payload: ChatRequestPayload,
  systemInstruction: string,
  onEvent: (evt: StreamChatEvent) => void,
  abortSignal?: AbortSignal,
): Promise<void> {
  const baseUrl = process.env.AI_COMPATIBLE_BASE_URL?.trim() || '';
  const apiKey = process.env.AI_COMPATIBLE_API_KEY?.trim() || '';
  const model = process.env.AI_COMPATIBLE_MODEL?.trim() || 'gpt-4o-mini';

  if (!baseUrl || !apiKey) {
    throw new Error(
      'Compatible External Engine is not configured in server secrets. Switch to Google Gemini Neural Engine or set AI_COMPATIBLE_BASE_URL and AI_COMPATIBLE_API_KEY.',
    );
  }
  if (!isSafeExternalBaseUrl(baseUrl)) {
    throw new Error('Configured AI_COMPATIBLE_BASE_URL is invalid or blocked.');
  }

  onEvent({ type: 'meta', modelUsed: model, providerUsed: 'Compatible External Engine' });

  const attachmentText = (payload.attachments || [])
    .filter((a) => a.textContent)
    .map((a) => `\n[Attached File: ${a.name}]\n${a.textContent}`)
    .join('\n');

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const messages = [
    { role: 'system', content: systemInstruction },
    ...payload.history.slice(-10).map((t) => ({ role: t.role, content: t.content })),
    { role: 'user', content: `${payload.message}${attachmentText}` },
  ];

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, messages, stream: true }),
    signal: abortSignal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Compatible provider HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullReply = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const deltaText = parsed.choices?.[0]?.delta?.content;
        if (deltaText) {
          fullReply += deltaText;
          onEvent({ type: 'delta', text: deltaText });
        }
      } catch {
        // Ignore partial chunk
      }
    }
  }

  const reply = fullReply.trim() || 'No response generated.';
  onEvent({
    type: 'done',
    payload: {
      reply,
      language: detectLanguage(reply),
      citations: [],
      memoryProposal: '',
      noteProposal: null,
      providerUsed: 'Compatible External Engine',
      modelUsed: model,
    },
  });
}

function buildToolsList(
  payload: ChatRequestPayload,
  complexity: RequestComplexity,
): Array<Record<string, unknown>> {
  const tools: Array<Record<string, unknown>> = [];

  if (complexity.needsSearch) {
    tools.push({ type: 'google_search' });
  }

  if (complexity.needsMath || payload.reasoningMode === 'deep' || payload.mode === 'coding') {
    tools.push({
      type: 'function',
      name: 'calculate_math',
      description: 'Safely evaluate an arithmetic or algebraic mathematical expression.',
      parameters: {
        type: 'object',
        properties: {
          expression: {
            type: 'string',
            description: 'Mathematical expression using numbers and + - * / ^ % ( )',
          },
        },
        required: ['expression'],
      },
    });
  }

  if (complexity.needsTime) {
    tools.push({
      type: 'function',
      name: 'get_current_datetime',
      description: 'Get the current ISO date, day of week, and formatted time.',
      parameters: {
        type: 'object',
        properties: {
          timezone: {
            type: 'string',
            description: 'Optional IANA timezone, e.g. Asia/Dhaka or America/Los_Angeles',
          },
        },
      },
    });
  }

  if (complexity.needsMemory) {
    tools.push({
      type: 'function',
      name: 'propose_memory',
      description:
        'Propose saving a concise long-term memory about the owner for explicit owner approval.',
      parameters: {
        type: 'object',
        properties: {
          memory: {
            type: 'string',
            description: 'Concise factual statement to remember about the owner (max 240 chars).',
          },
          category: {
            type: 'string',
            description: 'One of: preference, identity, project, rule, fact',
          },
        },
        required: ['memory', 'category'],
      },
    });
  }

  if (complexity.needsNote) {
    tools.push({
      type: 'function',
      name: 'propose_note_or_reminder',
      description: 'Create a note or reminder suggestion when the owner asks to save a note or reminder.',
      parameters: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            description: 'Either "note" or "reminder"',
          },
          title: {
            type: 'string',
            description: 'Short clear title (max 120 chars)',
          },
          content: {
            type: 'string',
            description: 'Optional details for the note or reminder',
          },
          dueAt: {
            type: 'string',
            description: 'Optional date/time text or ISO string for reminders, or empty string',
          },
        },
        required: ['kind', 'title'],
      },
    });
  }

  return tools;
}

function buildMultimodalUserBlocks(
  message: string,
  attachments?: ChatAttachment[],
): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];

  for (const att of attachments || []) {
    if (att.dataBase64 && att.mimeType.startsWith('image/')) {
      blocks.push({
        type: 'image',
        mime_type: att.mimeType,
        data: att.dataBase64,
      });
    } else if (att.dataBase64 && att.mimeType === 'application/pdf') {
      blocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: att.dataBase64,
      });
    } else if (att.textContent) {
      blocks.push({
        type: 'text',
        text: `[Uploaded File: ${att.name} (${att.mimeType})]\n${att.textContent.slice(0, 48000)}`,
      });
    }
  }

  blocks.push({ type: 'text', text: message });
  return blocks;
}

function isTransientNetworkError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('timeout') ||
    msg.includes('fetch failed') ||
    msg.includes('429') ||
    msg.includes('503')
  );
}

function isFallbackEligibleError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    isTransientNetworkError(err) ||
    msg.includes('404') ||
    msg.includes('403') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('UNAVAILABLE')
  );
}

const RESPONSE_CACHE_TTL_MS = 5 * 60_000;
const RESPONSE_CACHE_MAX = 60;
const quickReplyCache = new Map<string, { expiresAt: number; payload: ChatResponsePayload }>();

function getQuickCacheKey(payload: ChatRequestPayload, complexity: RequestComplexity): string | null {
  if (
    payload.providerId !== 'gemini' ||
    payload.history.length > 0 ||
    (payload.attachments?.length ?? 0) > 0 ||
    payload.reasoningMode === 'deep' ||
    complexity.needsSearch ||
    complexity.needsTime ||
    complexity.needsMemory ||
    complexity.needsNote ||
    payload.message.trim().length > 180
  ) {
    return null;
  }
  const normalized = payload.message.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${payload.profile.assistantName}:${payload.profile.primaryLanguage}:${payload.mode}:${payload.preferredFastModel || DEFAULT_FAST_MODEL}:${normalized}`;
}

function setQuickCacheEntry(key: string, payload: ChatResponsePayload): void {
  if (quickReplyCache.size >= RESPONSE_CACHE_MAX) {
    const oldest = quickReplyCache.keys().next().value;
    if (oldest) quickReplyCache.delete(oldest);
  }
  quickReplyCache.set(key, { expiresAt: Date.now() + RESPONSE_CACHE_TTL_MS, payload });
}

export async function streamAssistantReply(
  payload: ChatRequestPayload,
  onEvent: (evt: StreamChatEvent) => void,
  abortSignal?: AbortSignal,
): Promise<void> {
  const complexity = classifyRequestComplexity(payload);

  // Instant return on deterministic stateless Q&A cache hit
  const cacheKey = getQuickCacheKey(payload, complexity);
  if (cacheKey) {
    const cached = quickReplyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      onEvent({
        type: 'meta',
        modelUsed: `${cached.payload.modelUsed} · Instant`,
        providerUsed: cached.payload.providerUsed,
      });
      onEvent({ type: 'delta', text: cached.payload.reply });
      onEvent({ type: 'done', payload: cached.payload });
      return;
    }
    if (cached) quickReplyCache.delete(cacheKey);
  }

  // Lean context window keeps prompt tokens small for sub-second TTFT
  const historySliceCount = complexity.isSimple ? 4 : 8;
  const historyCharCap = complexity.isSimple ? 420 : 1400;
  const historyTranscript =
    payload.history.length > 0
      ? payload.history
          .slice(-historySliceCount)
          .map(
            (t) =>
              `${t.role === 'user' ? 'Owner' : 'JARVIS'}: ${t.content.slice(0, historyCharCap)}`,
          )
          .join('\n')
      : '';

  const systemInstruction = buildSystemInstruction(
    payload.profile,
    payload.memories,
    payload.mode,
    complexity,
    historyTranscript,
  );

  if (payload.providerId === 'compatible') {
    await runCompatibleProviderStream(payload, systemInstruction, onEvent, abortSignal);
    return;
  }

  const client = getStandardAiClient();
  if (!client) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Set it in Settings > Secrets to use JARVIS AI.',
    );
  }

  const modelChain = resolveModelChain(
    payload.reasoningMode,
    complexity.isSimple,
    payload.preferredFastModel,
    payload.preferredDeepModel,
  );
  const tools = buildToolsList(payload, complexity);
  const userBlocks = buildMultimodalUserBlocks(payload.message, payload.attachments);
  const initialInput = [{ type: 'user_input' as const, content: userBlocks }];

  let lastError: unknown = null;

  for (let chainIdx = 0; chainIdx < modelChain.length; chainIdx += 1) {
    if (abortSignal?.aborted) return;

    const candidate = modelChain[chainIdx];
    const isFallback = chainIdx > 0;
    onEvent({
      type: 'meta',
      modelUsed: candidate.label,
      providerUsed: 'Google Gemini Neural Engine',
    });

    if (isFallback) {
      onEvent({
        type: 'status',
        message: `Switching to ${candidate.label} for availability...`,
      });
    }

    let anyDeltaEmitted = false;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (abortSignal?.aborted) return;
      try {
        let proposedMemory = '';
        let proposedNote: NoteProposalPayload | null = null;
        let accumulatedText = '';
        const citationMap = new Map<string, CitationItem>();

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let currentSteps: any[] = [...initialInput];

        for (let round = 0; round < 3; round += 1) {
          if (abortSignal?.aborted) return;

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const roundFunctionCalls: any[] = [];
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          let completedSteps: any[] = [];
          let roundOutputText = '';

          const stream = await client.interactions.create(
            {
              model: candidate.model,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              input: currentSteps as any,
              system_instruction: systemInstruction,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              ...(tools.length > 0 ? { tools: tools as any } : {}),
              generation_config: { thinking_level: candidate.thinking_level },
              stream: true,
              store: false,
            },
            {
              signal: abortSignal,
              timeout: payload.reasoningMode === 'deep' || complexity.needsSearch ? 45_000 : 20_000,
            },
          );

          for await (const event of stream) {
            if (abortSignal?.aborted) return;

            if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
              anyDeltaEmitted = true;
              accumulatedText += event.delta.text;
              roundOutputText += event.delta.text;
              onEvent({ type: 'delta', text: event.delta.text });
            } else if (event.event_type === 'step.start' && event.step) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const st = event.step as any;
              if (st.type === 'model_output') {
                for (const block of st.content ?? []) {
                  if (block.type === 'text') {
                    for (const ann of block.annotations ?? []) {
                      if (ann.type === 'url_citation' && ann.url && !citationMap.has(ann.url)) {
                        citationMap.set(ann.url, {
                          url: ann.url,
                          title: ann.title || ann.url,
                        });
                      }
                    }
                  }
                }
              }
            } else if (event.event_type === 'interaction.completed' && event.interaction) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const inter = event.interaction as any;
              completedSteps = inter.steps ?? [];
              if (!roundOutputText && inter.output_text) {
                anyDeltaEmitted = true;
                accumulatedText += inter.output_text;
                onEvent({ type: 'delta', text: inter.output_text });
              }
              for (const step of completedSteps) {
                if (step.type === 'function_call') {
                  roundFunctionCalls.push(step);
                } else if (step.type === 'model_output') {
                  for (const block of step.content ?? []) {
                    if (block.type === 'text') {
                      for (const ann of block.annotations ?? []) {
                        if (ann.type === 'url_citation' && ann.url && !citationMap.has(ann.url)) {
                          citationMap.set(ann.url, {
                            url: ann.url,
                            title: ann.title || ann.url,
                          });
                        }
                      }
                    }
                  }
                }
              }
            }
          }

          currentSteps = [...currentSteps, ...completedSteps];

          if (roundFunctionCalls.length === 0) {
            break;
          }

          onEvent({ type: 'status', message: 'Executing assistant tools...' });

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const resultSteps = roundFunctionCalls.map((call: any) => {
            const args = (call.arguments ?? {}) as Record<string, unknown>;
            let output: Record<string, unknown> = { status: 'ok' };

            if (call.name === 'calculate_math') {
              try {
                const val = evaluateMathExpression(String(args.expression ?? ''));
                output = { expression: args.expression, result: val };
              } catch (err) {
                output = { error: err instanceof Error ? err.message : 'Invalid expression' };
              }
            } else if (call.name === 'get_current_datetime') {
              const now = new Date();
              const tz = typeof args.timezone === 'string' && args.timezone ? args.timezone : 'UTC';
              try {
                const formatted = new Intl.DateTimeFormat('en-US', {
                  dateStyle: 'full',
                  timeStyle: 'long',
                  timeZone: tz,
                }).format(now);
                output = { iso: now.toISOString(), timezone: tz, formatted };
              } catch {
                output = { iso: now.toISOString(), timezone: 'UTC', formatted: now.toUTCString() };
              }
            } else if (call.name === 'propose_memory') {
              const memText = String(args.memory ?? '').trim().slice(0, 480);
              if (memText) proposedMemory = memText;
              output = {
                queuedForOwnerApproval: true,
                note: 'Attached memory proposal for owner confirmation.',
              };
            } else if (call.name === 'propose_note_or_reminder') {
              const kind = args.kind === 'reminder' ? 'reminder' : 'note';
              const title = String(args.title ?? '').trim().slice(0, 150);
              const content = String(args.content ?? '').trim().slice(0, 2000);
              const dueAt = String(args.dueAt ?? '').trim().slice(0, 64);
              if (title) {
                proposedNote = { kind, title, content, dueAt };
              }
              output = {
                queuedForOwnerConfirmation: true,
                title,
                kind,
              };
            }

            return {
              type: 'function_result' as const,
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(output),
            };
          });

          currentSteps.push(...resultSteps);
        }

        const finalReply = accumulatedText.trim();
        if (!finalReply) {
          throw new Error('Empty response received from model.');
        }

        const donePayload: ChatResponsePayload = {
          reply: finalReply,
          language: detectLanguage(finalReply),
          citations: Array.from(citationMap.values()).slice(0, 15),
          memoryProposal: proposedMemory,
          noteProposal: proposedNote,
          providerUsed: 'Google Gemini Neural Engine',
          modelUsed: candidate.label,
          fallbackUsed: isFallback,
        };

        if (cacheKey && !proposedMemory && !proposedNote && donePayload.citations.length === 0) {
          setQuickCacheEntry(cacheKey, donePayload);
        }

        onEvent({ type: 'done', payload: donePayload });
        return;
      } catch (err) {
        if (abortSignal?.aborted) return;
        lastError = err;

        // Fast jittered retry on transient network error if nothing streamed yet
        if (attempt === 0 && !anyDeltaEmitted && isTransientNetworkError(err)) {
          await new Promise((r) => setTimeout(r, 180 + Math.floor(Math.random() * 160)));
          continue;
        }

        // Fall back to next candidate model if eligible, or surface error
        if (anyDeltaEmitted || !isFallbackEligibleError(err) || chainIdx === modelChain.length - 1) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 320 * (chainIdx + 1)));
        break;
      }
    }
  }

  throw lastError ?? new Error('Unable to reach AI provider.');
}

export async function generateAssistantReply(
  payload: ChatRequestPayload,
): Promise<ChatResponsePayload> {
  let finalPayload: ChatResponsePayload | null = null;
  await streamAssistantReply(payload, (evt) => {
    if (evt.type === 'done') {
      finalPayload = evt.payload;
    }
  });
  if (!finalPayload) {
    throw new Error('JARVIS did not receive text output from the AI model. Please try again.');
  }
  return finalPayload;
}

let ttsQuotaCooldownUntil = 0;

function isQuotaError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('429') || msg.includes('rate limit') || msg.includes('too_many_requests') || msg.includes('resource_exhausted');
}

function cleanSpeakableText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted for brevity. ')
    .replace(/[`*_#>]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2800);
}

export function isNeuralTtsCooldownActive(): boolean {
  return Date.now() < ttsQuotaCooldownUntil;
}

export async function synthesizeVoiceSpeech(
  text: string,
  language: 'en' | 'bn' | 'mixed',
  voice: VoiceChoice,
): Promise<{ audioBase64: string; mimeType: string }> {
  if (Date.now() < ttsQuotaCooldownUntil) {
    throw new Error('TTS_QUOTA_EXHAUSTED: Neural TTS daily quota cooldown active.');
  }

  const client = getAudioAiClient();
  if (!client) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment for voice synthesis.',
    );
  }

  const speakableText = cleanSpeakableText(text);
  if (!speakableText) {
    throw new Error('Nothing to speak.');
  }

  const langTag = language === 'bn' ? 'bn-BD' : 'en-US';
  const styleHint =
    language === 'bn'
      ? 'Natural, respectful, warm, articulate male personal AI assistant speaking clear Bengali.'
      : 'Calm, confident, articulate, warm personal AI assistant voice.';

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: speakableText,
          annotations: [
            {
              type: 'speech_metadata',
              style: styleHint,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: langTag,
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      throw new Error('Voice synthesis did not return audio data.');
    }

    return {
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    };
  } catch (err) {
    if (isQuotaError(err)) {
      ttsQuotaCooldownUntil = Date.now() + 5 * 60_000;
      throw new Error('TTS_QUOTA_EXHAUSTED: Neural TTS daily quota reached; falling back to instant voice.');
    }
    throw err;
  }
}

export async function streamVoiceSpeech(
  text: string,
  language: 'en' | 'bn' | 'mixed',
  voice: VoiceChoice,
  onPcmChunk: (chunk: Buffer) => void,
  abortSignal?: AbortSignal,
): Promise<void> {
  if (Date.now() < ttsQuotaCooldownUntil) {
    throw new Error('TTS_QUOTA_EXHAUSTED: Neural TTS daily quota cooldown active.');
  }

  const client = getAudioAiClient();
  if (!client) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }

  const speakableText = cleanSpeakableText(text);
  if (!speakableText) {
    throw new Error('Nothing to speak.');
  }

  const langTag = language === 'bn' ? 'bn-BD' : 'en-US';
  const styleHint =
    language === 'bn'
      ? 'Natural, warm, articulate male personal AI assistant speaking clear Bengali.'
      : 'Calm, crisp, warm personal AI assistant voice.';

  try {
    const stream = await client.interactions.create(
      {
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: speakableText,
            annotations: [{ type: 'speech_metadata', style: styleHint }],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language: langTag, voice }],
        },
        stream: true,
        store: false,
      },
      { signal: abortSignal },
    );

    let emittedAny = false;
    for await (const event of stream) {
      if (abortSignal?.aborted) return;
      if (event.event_type === 'step.delta' && event.delta?.type === 'audio' && event.delta.data) {
        emittedAny = true;
        onPcmChunk(Buffer.from(event.delta.data, 'base64'));
      }
    }
    if (!emittedAny) {
      throw new Error('Streaming TTS returned no audio chunks.');
    }
  } catch (err) {
    if (isQuotaError(err)) {
      ttsQuotaCooldownUntil = Date.now() + 5 * 60_000;
      throw new Error('TTS_QUOTA_EXHAUSTED: Neural TTS daily quota reached; falling back to instant voice.');
    }
    throw err;
  }
}

export async function transcribeVoiceAudio(
  audioBase64: string,
  mimeType: string,
  languageHint: 'auto' | 'en' | 'bn',
): Promise<string> {
  const client = getAudioAiClient();
  if (!client) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment for audio transcription.',
    );
  }

  const prompt =
    languageHint === 'bn'
      ? 'Transcribe this speech accurately in Bengali (or English if spoken in English). Return only the spoken transcript.'
      : languageHint === 'en'
        ? 'Transcribe this speech accurately in English (or Bengali if spoken in Bengali). Return only the spoken transcript.'
        : 'Accurately transcribe this speech. Detect whether the speaker uses English, Bengali (বাংলা), or both, and preserve the original language(s). Return only the transcript.';

  const interaction = await client.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: audioBase64,
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    store: false,
  });

  return (interaction.output_text || '').trim();
}

const IMAGE_STYLE_PROMPTS: Record<ImageStyle, string> = {
  realistic:
    'Photorealistic, natural studio and environmental lighting, crisp optical detail, lifelike textures, high-definition photograph.',
  anime:
    'High-craft anime illustration, expressive cel shading, clean line art, rich atmospheric lighting, detailed background.',
  '3d':
    'Detailed 3D CGI rendering, physically based materials, realistic reflections, studio rim lighting, clean depth of field.',
  wallpaper:
    'Ultra-crisp wallpaper composition, balanced negative space, vivid clarity, rich color harmony, clean edges.',
  cinematic:
    'Cinematic film still, atmospheric depth, dramatic lighting, refined color grading, wide lens framing.',
  digital_art:
    'Detailed digital concept art, expressive brushwork, dramatic composition, polished illustration.',
  minimal:
    'Clean minimalist graphic composition, refined geometry, restrained palette, crisp contrast.',
};

export async function generateImageAsset(
  uid: string,
  params: {
    prompt: string;
    style: ImageStyle;
    aspectRatio: ImageAspectRatio;
    quality: ImageQuality;
  },
): Promise<GeneratedImageResult> {
  const client = getStandardAiClient();
  if (!client) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set a paid Gemini API key in Settings > Secrets for image generation.',
    );
  }

  const styledPrompt = `${params.prompt.trim()}. Visual direction: ${IMAGE_STYLE_PROMPTS[params.style]}`;
  const isHd = params.quality === 'hd';
  const model = isHd ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const responseFormat: Record<string, unknown> = {
    type: 'image',
    aspect_ratio: params.aspectRatio,
  };
  if (isHd) {
    responseFormat.image_size = '2K';
  }

  const interaction = await client.interactions.create(
    {
      model,
      input: styledPrompt,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response_format: responseFormat as any,
      store: false,
    },
    { timeout: isHd ? 90_000 : 60_000 },
  );

  let imgData = interaction.output_image?.data;
  let mimeType = interaction.output_image?.mime_type || 'image/png';

  if (!imgData) {
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'image' && block.data) {
            imgData = block.data;
            mimeType = block.mime_type || 'image/png';
            break;
          }
        }
      }
      if (imgData) break;
    }
  }

  if (!imgData) {
    throw new Error(
      `Image generation did not return image data (status: ${interaction.status ?? 'unknown'}). Ensure your selected Gemini API key has paid billing enabled.`,
    );
  }

  const buffer = Buffer.from(imgData, 'base64');
  const mediaFileId = `img_${crypto.randomBytes(10).toString('hex')}`;
  const ext =
    mimeType.includes('jpeg') || mimeType.includes('jpg')
      ? 'jpg'
      : mimeType.includes('webp')
        ? 'webp'
        : 'png';

  saveMediaBuffer(uid, mediaFileId, ext, buffer);

  return {
    mediaFileId,
    imageBase64: imgData,
    mimeType,
    sizeBytes: buffer.length,
    modelUsed: model,
    style: params.style,
    aspectRatio: params.aspectRatio,
    resolution: isHd ? '2K' : '1K',
  };
}

const videoJobs = new Map<string, VideoJobRecord>();

export function getVideoJob(uid: string, jobId: string): VideoJobRecord | null {
  const job = videoJobs.get(jobId);
  if (!job || job.uid !== uid) return null;
  return job;
}

export function startVideoGenerationJob(
  uid: string,
  params: {
    prompt: string;
    aspectRatio: VideoAspectRatio;
    duration: VideoDuration;
    resolution: VideoResolution;
    sourceImageBase64?: string;
    sourceImageMimeType?: string;
  },
): VideoJobRecord {
  const client = getMediaBetaAiClient();
  if (!client) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set a paid Gemini API key in Settings > Secrets for video generation.',
    );
  }

  const jobId = `vjob_${crypto.randomBytes(10).toString('hex')}`;
  const now = Date.now();
  const job: VideoJobRecord = {
    jobId,
    uid,
    status: 'queued',
    progressMessage: 'Submitting video generation request to neural video engine...',
    startedAt: now,
    updatedAt: now,
  };
  videoJobs.set(jobId, job);

  if (videoJobs.size > 50) {
    const oldestKey = videoJobs.keys().next().value;
    if (oldestKey) videoJobs.delete(oldestKey);
  }

  void (async () => {
    try {
      job.status = 'generating';
      job.progressMessage = `Generating ${params.duration} ${params.resolution} video frames...`;
      job.updatedAt = Date.now();

      const inputPayload =
        params.sourceImageBase64 && params.sourceImageMimeType
          ? [
              {
                type: 'image' as const,
                mime_type: params.sourceImageMimeType,
                data: params.sourceImageBase64,
              },
              {
                type: 'text' as const,
                text: params.prompt.trim(),
              },
            ]
          : params.prompt.trim();

      const interaction = await client.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          input: inputPayload as any,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: params.aspectRatio,
            duration: params.duration,
            resolution: params.resolution,
          },
        },
        { timeout: 300_000 },
      );

      job.status = 'downloading';
      job.progressMessage = 'Finalizing MP4 video stream...';
      job.updatedAt = Date.now();

      const videoPart = interaction.output_video;
      let videoBuffer: Buffer;
      const mimeType = videoPart?.mime_type || 'video/mp4';

      if (videoPart?.data) {
        videoBuffer = Buffer.from(videoPart.data, 'base64');
      } else if (videoPart?.uri) {
        const parsedUri = new URL(videoPart.uri);
        if (
          parsedUri.protocol !== 'https:' ||
          parsedUri.hostname !== 'generativelanguage.googleapis.com'
        ) {
          throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
        }
        const upstream = await fetch(parsedUri, {
          headers: { 'x-goog-api-key': getGeminiApiKey() },
        });
        if (!upstream.ok) {
          throw new Error(`Video download failed: HTTP ${upstream.status}`);
        }
        videoBuffer = Buffer.from(await upstream.arrayBuffer());
      } else {
        throw new Error(
          `No video output returned (status: ${interaction.status ?? 'unknown'}). Ensure a paid Gemini API key is active.`,
        );
      }

      const mediaFileId = `vid_${crypto.randomBytes(10).toString('hex')}`;
      saveMediaBuffer(uid, mediaFileId, 'mp4', videoBuffer);

      job.status = 'completed';
      job.progressMessage = 'Video generation complete.';
      job.updatedAt = Date.now();
      job.result = {
        mediaFileId,
        mimeType,
        sizeBytes: videoBuffer.length,
        modelUsed: 'gemini-omni-1.2-flash',
        aspectRatio: params.aspectRatio,
        duration: params.duration,
        resolution: params.resolution,
        prompt: params.prompt.trim(),
      };
    } catch (err) {
      job.status = 'failed';
      job.progressMessage = 'Video generation failed.';
      job.updatedAt = Date.now();
      job.error = err instanceof Error ? err.message : 'Video generation failed.';
    }
  })();

  return job;
}
