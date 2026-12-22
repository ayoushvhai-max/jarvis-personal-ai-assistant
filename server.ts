import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express, { type NextFunction, type Response } from 'express';
import path from 'node:path';
import { requireAuth, warmAuthCerts, type AuthenticatedRequest } from './server/auth.ts';
import {
  generateAssistantReply,
  generateImageAsset,
  getConfiguredProviders,
  getVideoJob,
  isNeuralTtsCooldownActive,
  resolveUserMediaFile,
  startVideoGenerationJob,
  streamAssistantReply,
  streamVoiceSpeech,
  synthesizeVoiceSpeech,
  transcribeVoiceAudio,
  warmAiConnections,
  type AssistantMode,
  type ChatAttachment,
  type ChatRequestPayload,
  type ChatTurn,
  type ImageAspectRatio,
  type ImageQuality,
  type ImageStyle,
  type MemoryContextItem,
  type OwnerContext,
  type ReasoningMode,
  type VideoAspectRatio,
  type VideoDuration,
  type VideoResolution,
  type VoiceChoice,
} from './server/aiProvider.ts';
import {
  INTERNAL_BUILD_VERSION,
  MAX_UPLOAD_BYTES,
  UPLOADABLE_ARTIFACT_IDS,
  getReleaseManifest,
  getReleasesDir,
  isAuthorizedReleaseAdmin,
  registerUploadedArtifact,
  removeUploadedArtifact,
  resolveDownloadableArtifact,
  resolveSafeReleasePath,
  sanitizeReleaseFilename,
  saveAdminArtifactUpdate,
  saveUrlOverrides,
  validateInstallerSignature,
  type ReleasePlatformId,
} from './server/releases.ts';
import {
  createReleaseNoteRecord,
  deleteReleaseNoteRecord,
  getReleaseNotes,
  recordAutomatedReleasePublish,
  updateReleaseNoteRecord,
} from './server/releaseNotes.ts';
import {
  corsMiddleware,
  createRateLimiter,
  safeDecodeHeader,
  sanitizeDownloadFilename,
  securityHeadersMiddleware,
} from './server/security.ts';

const PORT = Number(process.env.PORT || 3000);
const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(corsMiddleware);
app.use('/api/', createRateLimiter({ windowMs: 60_000, max: 240, keyPrefix: 'api' }));
app.use(express.json({ limit: '18mb' }));

const aiRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 45,
  keyPrefix: 'ai',
  message: 'AI request rate limit reached. Please wait a few seconds before trying again.',
});
const voiceRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  keyPrefix: 'voice',
});
const adminReleaseRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 25,
  keyPrefix: 'admin-release',
});
const downloadRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  keyPrefix: 'release-download',
});

function parseChatPayload(body: Record<string, unknown>): ChatRequestPayload | { error: string } {
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 20000) {
    return { error: 'Message must be between 1 and 20,000 characters.' };
  }

  const rawHistory = Array.isArray(body.history) ? body.history : [];
  const history: ChatTurn[] = rawHistory
    .filter(
      (item): item is { role: 'user' | 'assistant'; content: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0,
    )
    .slice(-12)
    .map((item) => ({
      role: item.role,
      content: item.content.slice(0, 8000),
    }));

  const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
  const allowedMimes = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
  ]);
  const attachments: ChatAttachment[] = [];
  for (const item of rawAttachments.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 140) : 'file';
    const mimeType = typeof raw.mimeType === 'string' ? raw.mimeType.trim().toLowerCase() : '';
    const isTextMime = mimeType.startsWith('text/') || allowedMimes.has(mimeType);
    if (!isTextMime) continue;

    const dataBase64 =
      typeof raw.dataBase64 === 'string' && raw.dataBase64.length <= 12_000_000
        ? raw.dataBase64
        : undefined;
    const textContent =
      typeof raw.textContent === 'string' && raw.textContent.length <= 120_000
        ? raw.textContent
        : undefined;

    if (dataBase64 || textContent) {
      attachments.push({ name, mimeType, dataBase64, textContent });
    }
  }

  const rawProfile = (body.profile && typeof body.profile === 'object' ? body.profile : {}) as Record<
    string,
    unknown
  >;
  const profile: OwnerContext = {
    displayName:
      typeof rawProfile.displayName === 'string' && rawProfile.displayName.trim()
        ? rawProfile.displayName.trim().slice(0, 100)
        : 'Ayoush Hasan Ratul',
    preferredTitle:
      typeof rawProfile.preferredTitle === 'string' && rawProfile.preferredTitle.trim()
        ? rawProfile.preferredTitle.trim().slice(0, 60)
        : 'Sir',
    assistantName:
      typeof rawProfile.assistantName === 'string' && rawProfile.assistantName.trim()
        ? rawProfile.assistantName.trim().slice(0, 40)
        : 'JARVIS',
    primaryLanguage:
      rawProfile.primaryLanguage === 'en' || rawProfile.primaryLanguage === 'bn'
        ? rawProfile.primaryLanguage
        : 'auto',
    ownerBio: typeof rawProfile.ownerBio === 'string' ? rawProfile.ownerBio.slice(0, 1000) : '',
  };

  const rawMemories = Array.isArray(body.memories) ? body.memories : [];
  const memories: MemoryContextItem[] = rawMemories
    .filter(
      (m): m is Record<string, unknown> =>
        Boolean(m) && typeof m === 'object' && typeof m.content === 'string',
    )
    .slice(0, 24)
    .map((m) => ({
      content: String(m.content).slice(0, 1000),
      category: typeof m.category === 'string' ? m.category : 'fact',
      importance: typeof m.importance === 'string' ? m.importance : 'normal',
      pinned: Boolean(m.pinned),
    }));

  const reasoningMode: ReasoningMode =
    body.reasoningMode === 'quick' || body.reasoningMode === 'deep'
      ? body.reasoningMode
      : 'balanced';

  const mode: AssistantMode =
    body.mode === 'coding' ||
    body.mode === 'research' ||
    body.mode === 'translate' ||
    body.mode === 'voice'
      ? body.mode
      : 'general';

  const providerId: 'gemini' | 'compatible' =
    body.providerId === 'compatible' ? 'compatible' : 'gemini';

  const preferredFastModel =
    typeof body.preferredFastModel === 'string' ? body.preferredFastModel.trim() : undefined;
  const preferredDeepModel =
    typeof body.preferredDeepModel === 'string' ? body.preferredDeepModel.trim() : undefined;

  return {
    message,
    history,
    attachments,
    profile,
    memories,
    reasoningMode,
    mode,
    webSearch: Boolean(body.webSearch),
    providerId,
    preferredFastModel,
    preferredDeepModel,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    version: INTERNAL_BUILD_VERSION,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

app.get('/api/providers', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const forceCheck = req.query.check === '1';
    const providers = await getConfiguredProviders(forceCheck);
    res.json({ providers });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to check provider availability.';
    res.status(500).json({ error: msg });
  }
});

function requireReleaseAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!isAuthorizedReleaseAdmin(req.user?.email, req.user?.emailVerified)) {
    res.status(403).json({ error: 'Authorized release owner access required.' });
    return;
  }
  next();
}

app.get('/api/releases', (_req, res) => {
  res.json(getReleaseManifest(false));
});

app.get('/api/releases/admin', requireAuth, requireReleaseAdmin, (_req: AuthenticatedRequest, res) => {
  res.json({
    isAdmin: true,
    manifest: getReleaseManifest(true),
  });
});

app.put('/api/releases/config', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const rawUrls = (body.urls && typeof body.urls === 'object' ? body.urls : {}) as Record<
      string,
      string
    >;
    saveUrlOverrides(rawUrls);
    res.json(getReleaseManifest(true));
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to save release URLs.';
    res.status(400).json({ error: msg });
  }
});

app.put('/api/releases/admin/:artifactId', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const artifactId = String(req.params.artifactId || '');
    const body = req.body as Record<string, unknown>;
    const version = typeof body.version === 'string' ? body.version : undefined;
    const releaseNotes = typeof body.releaseNotes === 'string' ? body.releaseNotes : undefined;
    const downloadUrl = typeof body.downloadUrl === 'string' ? body.downloadUrl : undefined;
    const published = typeof body.published === 'boolean' ? body.published : undefined;

    const manifest = saveAdminArtifactUpdate(artifactId, {
      downloadUrl,
      version,
      releaseNotes,
      published,
    });
    if (published === true && version && (releaseNotes || downloadUrl)) {
      recordAutomatedReleasePublish({
        artifactId: artifactId as ReleasePlatformId,
        version,
        releaseNotes,
        downloadUrl,
      });
    }
    res.json(manifest);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to update release entry.';
    res.status(400).json({ error: msg });
  }
});

app.post('/api/releases/upload/:artifactId', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (req: AuthenticatedRequest, res) => {
  const artifactId = String(req.params.artifactId || '');
  if (!UPLOADABLE_ARTIFACT_IDS.has(artifactId)) {
    res.status(400).json({ error: 'Direct installer upload is only supported for Windows (.exe/.msi), Android (.apk/.aab), and macOS builds.' });
    return;
  }

  let safeFilename: string;
  let versionHeader: string | undefined;
  let notesHeader: string | undefined;
  try {
    const rawName = safeDecodeHeader(req.headers['x-file-name']) || `jarvis-${artifactId}`;
    safeFilename = sanitizeReleaseFilename(rawName, artifactId);
    versionHeader = safeDecodeHeader(req.headers['x-release-version']);
    notesHeader = safeDecodeHeader(req.headers['x-release-notes']);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid upload header.' });
    return;
  }
  const publishedHeader = req.headers['x-release-published'] === '0' ? false : true;

  const declaredLen = Number(req.headers['content-length'] || 0);
  if (Number.isFinite(declaredLen) && declaredLen > MAX_UPLOAD_BYTES) {
    res.status(413).json({ error: 'Installer exceeds the 210 MB maximum upload limit.' });
    return;
  }

  getReleasesDir();
  const finalPath = resolveSafeReleasePath(safeFilename);
  const tempPath = resolveSafeReleasePath(`.upload-${crypto.randomBytes(8).toString('hex')}-${safeFilename}`);
  if (!finalPath || !tempPath) {
    res.status(400).json({ error: 'Invalid upload destination path.' });
    return;
  }

  const outStream = fs.createWriteStream(tempPath);
  const hash = crypto.createHash('sha256');
  const headChunks: Buffer[] = [];
  let headLength = 0;
  let received = 0;
  let failed = false;

  const cleanupTemp = () => {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // Ignore cleanup failure
    }
  };
  outStream.on('close', () => {
    if (failed) cleanupTemp();
  });

  req.on('data', (chunk: Buffer) => {
    if (failed) return;
    received += chunk.length;
    if (received > MAX_UPLOAD_BYTES) {
      failed = true;
      req.pause();
      outStream.destroy();
      if (!res.headersSent) {
        res.status(413).json({ error: 'Installer exceeds the 210 MB maximum upload limit.' });
      }
      req.destroy();
      return;
    }
    if (headLength < 64) {
      const take = chunk.subarray(0, 64 - headLength);
      headChunks.push(take);
      headLength += take.length;
    }
    hash.update(chunk);
    outStream.write(chunk);
  });

  req.on('end', () => {
    if (failed) return;
    if (received === 0) {
      outStream.destroy();
      cleanupTemp();
      res.status(400).json({ error: 'Uploaded file is empty.' });
      return;
    }
    const sigCheck = validateInstallerSignature(safeFilename, Buffer.concat(headChunks));
    if (!sigCheck.valid) {
      outStream.destroy();
      cleanupTemp();
      res.status(400).json({ error: sigCheck.reason || 'Uploaded file failed signature validation.' });
      return;
    }
    outStream.end(() => {
      try {
        fs.renameSync(tempPath, finalPath);
        const sha256 = hash.digest('hex');
        const manifest = registerUploadedArtifact(artifactId, safeFilename, received, sha256, {
          version: versionHeader,
          releaseNotes: notesHeader,
          published: publishedHeader,
        });
        if (publishedHeader) {
          recordAutomatedReleasePublish({
            artifactId: artifactId as ReleasePlatformId,
            version: versionHeader || INTERNAL_BUILD_VERSION,
            releaseNotes: notesHeader,
          });
        }
        res.status(201).json(manifest);
      } catch (err) {
        cleanupTemp();
        const msg = err instanceof Error ? err.message : 'Failed to finalize uploaded build.';
        res.status(500).json({ error: msg });
      }
    });
  });

  req.on('error', () => {
    if (failed) return;
    failed = true;
    outStream.destroy();
    cleanupTemp();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Upload stream interrupted.' });
    }
  });
});

app.delete('/api/releases/upload/:artifactId', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const manifest = removeUploadedArtifact(String(req.params.artifactId || ''));
    res.json(manifest);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to delete build.' });
  }
});

app.get('/api/releases/download/:artifactId', downloadRateLimit, (req, res) => {
  const artifact = resolveDownloadableArtifact(String(req.params.artifactId || ''));
  if (!artifact) {
    res.status(404).json({ error: 'This release is not currently published for download.' });
    return;
  }
  const safeName = sanitizeDownloadFilename(artifact.filename);
  res.setHeader('Content-Length', String(artifact.sizeBytes));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.download(artifact.filePath, safeName);
});

// Public & Admin Release Notes API
app.get('/api/release-notes', (_req, res) => {
  res.json(getReleaseNotes(false));
});

app.get('/api/release-notes/admin', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (_req: AuthenticatedRequest, res) => {
  res.json({
    isAdmin: true,
    ...getReleaseNotes(true),
  });
});

app.post('/api/release-notes/admin', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const payload = createReleaseNoteRecord((req.body || {}) as Record<string, unknown>);
    res.status(201).json({ isAdmin: true, ...payload });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to create release note.';
    const status = msg.includes('already exists') ? 409 : 400;
    res.status(status).json({ error: msg });
  }
});

app.put('/api/release-notes/admin/:id', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const id = String(req.params.id || '');
    const payload = updateReleaseNoteRecord(id, (req.body || {}) as Record<string, unknown>);
    res.json({ isAdmin: true, ...payload });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to update release note.';
    const status = msg.includes('not found') ? 404 : msg.includes('already uses') ? 409 : 400;
    res.status(status).json({ error: msg });
  }
});

app.delete('/api/release-notes/admin/:id', adminReleaseRateLimit, requireAuth, requireReleaseAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const id = String(req.params.id || '');
    const payload = deleteReleaseNoteRecord(id);
    res.json({ isAdmin: true, ...payload });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to delete release note.';
    const status = msg.includes('not found') ? 404 : 400;
    res.status(status).json({ error: msg });
  }
});

app.post('/api/chat/stream', aiRateLimit, requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = parseChatPayload(req.body as Record<string, unknown>);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  let clientClosed = false;

  res.on('close', () => {
    clientClosed = true;
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  const writeSse = (data: unknown) => {
    if (clientClosed) return;
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await streamAssistantReply(
      parsed,
      (evt) => {
        writeSse(evt);
      },
      abortController.signal,
    );
  } catch (error) {
    if (!clientClosed && !abortController.signal.aborted) {
      const msg = error instanceof Error ? error.message : 'Failed to stream assistant response.';
      writeSse({ type: 'error', error: msg });
    }
  } finally {
    if (!clientClosed) {
      res.end();
    }
  }
});

app.post('/api/chat', aiRateLimit, requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = parseChatPayload(req.body as Record<string, unknown>);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const result = await generateAssistantReply(parsed);
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to generate assistant response.';
    const status = msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') ? 403 : 500;
    res.status(status).json({ error: msg });
  }
});

app.post('/api/voice/tts', voiceRateLimit, requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    if (isNeuralTtsCooldownActive()) {
      res.status(429).json({
        error: 'TTS_QUOTA_EXHAUSTED: Neural TTS daily quota reached; using instant voice.',
        code: 'TTS_QUOTA_EXHAUSTED',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const language: 'en' | 'bn' | 'mixed' =
      body.language === 'bn' || body.language === 'mixed' ? body.language : 'en';

    const allowedVoices: VoiceChoice[] = ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'];
    const voice: VoiceChoice = allowedVoices.includes(body.voice as VoiceChoice)
      ? (body.voice as VoiceChoice)
      : 'Charon';

    const audio = await synthesizeVoiceSpeech(text, language, voice);
    res.json(audio);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Voice synthesis failed.';
    const status = msg.includes('TTS_QUOTA_EXHAUSTED') ? 429 : 500;
    res.status(status).json({ error: msg, code: status === 429 ? 'TTS_QUOTA_EXHAUSTED' : undefined });
  }
});

app.post('/api/voice/tts/stream', voiceRateLimit, requireAuth, async (req: AuthenticatedRequest, res) => {
  if (isNeuralTtsCooldownActive()) {
    res.status(429).json({
      error: 'TTS_QUOTA_EXHAUSTED: Neural TTS daily quota reached; using instant voice.',
      code: 'TTS_QUOTA_EXHAUSTED',
    });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    res.status(400).json({ error: 'Text is required for speech synthesis.' });
    return;
  }

  const language: 'en' | 'bn' | 'mixed' =
    body.language === 'bn' || body.language === 'mixed' ? body.language : 'en';

  const allowedVoices: VoiceChoice[] = ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'];
  const voice: VoiceChoice = allowedVoices.includes(body.voice as VoiceChoice)
    ? (body.voice as VoiceChoice)
    : 'Charon';

  const abortController = new AbortController();
  let clientClosed = false;
  let headersSent = false;

  res.on('close', () => {
    clientClosed = true;
    abortController.abort();
  });

  try {
    await streamVoiceSpeech(
      text,
      language,
      voice,
      (pcmChunk) => {
        if (clientClosed) return;
        if (!headersSent) {
          headersSent = true;
          res.status(200);
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('X-Audio-Format', 'audio/l16;rate=24000;channels=1');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.flushHeaders?.();
        }
        res.write(pcmChunk);
      },
      abortController.signal,
    );
    if (!clientClosed) {
      res.end();
    }
  } catch (error) {
    if (!clientClosed && !abortController.signal.aborted) {
      const msg = error instanceof Error ? error.message : 'Streaming voice synthesis failed.';
      if (!headersSent) {
        const status = msg.includes('TTS_QUOTA_EXHAUSTED') ? 429 : 500;
        res.status(status).json({ error: msg, code: status === 429 ? 'TTS_QUOTA_EXHAUSTED' : undefined });
      } else {
        res.end();
      }
    }
  }
});

app.post('/api/voice/transcribe', voiceRateLimit, requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'audio/webm';

    if (!audioBase64 || audioBase64.length > 9_000_000) {
      res.status(400).json({ error: 'Valid audio payload is required.' });
      return;
    }
    if (!mimeType.startsWith('audio/')) {
      res.status(400).json({ error: 'Unsupported audio MIME type.' });
      return;
    }

    const languageHint =
      body.languageHint === 'bn' || body.languageHint === 'en' ? body.languageHint : 'auto';
    const text = await transcribeVoiceAudio(audioBase64, mimeType, languageHint);
    res.json({ text });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Audio transcription failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/images/generate', aiRateLimit, requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 2000) {
      res.status(400).json({ error: 'Image prompt must be between 1 and 2,000 characters.' });
      return;
    }

    const allowedStyles: ImageStyle[] = [
      'realistic',
      'anime',
      '3d',
      'wallpaper',
      'cinematic',
      'digital_art',
      'minimal',
    ];
    const style: ImageStyle = allowedStyles.includes(body.style as ImageStyle)
      ? (body.style as ImageStyle)
      : 'realistic';

    const allowedRatios: ImageAspectRatio[] = ['1:1', '16:9', '9:16', '4:3', '3:4'];
    const aspectRatio: ImageAspectRatio = allowedRatios.includes(body.aspectRatio as ImageAspectRatio)
      ? (body.aspectRatio as ImageAspectRatio)
      : '1:1';

    const quality: ImageQuality = body.quality === 'hd' ? 'hd' : 'standard';

    const result = await generateImageAsset(uid, {
      prompt,
      style,
      aspectRatio,
      quality,
    });
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Image generation failed.';
    const status = msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') ? 403 : 500;
    res.status(status).json({ error: msg });
  }
});

app.post('/api/videos/jobs', aiRateLimit, requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 2000) {
      res.status(400).json({ error: 'Video prompt must be between 1 and 2,000 characters.' });
      return;
    }

    const aspectRatio: VideoAspectRatio = body.aspectRatio === '9:16' ? '9:16' : '16:9';
    const allowedDurations: VideoDuration[] = ['5s', '8s', '10s', '15s'];
    const duration: VideoDuration = allowedDurations.includes(body.duration as VideoDuration)
      ? (body.duration as VideoDuration)
      : '8s';
    const resolution: VideoResolution = body.resolution === '1080p' ? '1080p' : '720p';

    const sourceImageBase64 =
      typeof body.sourceImageBase64 === 'string' && body.sourceImageBase64.length <= 12_000_000
        ? body.sourceImageBase64.trim()
        : undefined;
    const sourceImageMimeType =
      typeof body.sourceImageMimeType === 'string' && body.sourceImageMimeType.startsWith('image/')
        ? body.sourceImageMimeType.trim()
        : undefined;

    const job = startVideoGenerationJob(uid, {
      prompt,
      aspectRatio,
      duration,
      resolution,
      sourceImageBase64,
      sourceImageMimeType,
    });

    res.status(202).json({
      jobId: job.jobId,
      status: job.status,
      progressMessage: job.progressMessage,
      elapsedSeconds: 0,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to start video generation.';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/videos/jobs/:jobId', requireAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const job = getVideoJob(uid, String(req.params.jobId || ''));
  if (!job) {
    res.status(404).json({ error: 'Video generation job not found.' });
    return;
  }

  res.json({
    jobId: job.jobId,
    status: job.status,
    progressMessage: job.progressMessage,
    elapsedSeconds: Math.round((Date.now() - job.startedAt) / 1000),
    error: job.error,
    result: job.result,
  });
});

app.get('/api/media/:mediaFileId', requireAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const found = resolveUserMediaFile(uid, String(req.params.mediaFileId || ''));
  if (!found) {
    res.status(404).json({ error: 'Media file not found on server storage.' });
    return;
  }

  res.setHeader('Content-Type', found.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.query.download === '1') {
    const safeName = sanitizeDownloadFilename(found.filename);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  res.sendFile(found.filePath);
});

app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: Response, _next: NextFunction) => {
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON request payload.' });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request payload exceeds the maximum allowed size.' });
    return;
  }
  const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
  console.error(`[server-error] ${status} ${err?.name || 'Error'}`);
  res.status(status).json({ error: status < 500 ? 'Request could not be processed.' : 'Internal server error.' });
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  warmAuthCerts();
  warmAiConnections();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start JARVIS server:', err);
  process.exit(1);
});
