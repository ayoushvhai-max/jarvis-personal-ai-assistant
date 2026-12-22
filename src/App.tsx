import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Bell,
  BookmarkPlus,
  Brain,
  Check,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Home,
  Image as ImageIcon,
  Info,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithEmail, signUpWithEmail, signOutOwner, type LocalUser } from './lib/firebase';
import {
  addMessage,
  clearMessageMemoryProposal,
  createConversation,
  createMemory,
  createNote,
  createOwnerProfile,
  deleteConversation,
  deleteMediaHistoryItem,
  deleteMemory,
  deleteNote,
  exportOwnerArchive,
  fetchOwnerProfile,
  saveMediaHistoryItem,
  subscribeConversations,
  subscribeMediaHistory,
  subscribeMemories,
  subscribeMessages,
  subscribeNotes,
  updateMemory,
  updateNote,
  updateOwnerProfile,
} from './lib/jarvisDb';
import { fetchProviders, fetchReleaseNotes, streamChatMessage } from './lib/apiClient';
import { classifyLocalCommand } from './lib/commandRouter';
import {
  loadModelPreferences,
  loadPerformanceSetting,
  resolvePerformanceMode,
  saveModelPreferences,
  savePerformanceSetting,
} from './lib/performance';
import { useVoiceAssistant, type VoiceLanguageMode } from './hooks/useVoiceAssistant';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { OwnerOnboarding } from './components/OwnerOnboarding';
import { AcousticCore, RoboticCoreBackdrop, VoiceWaveform } from './components/AcousticCore';
import { HomeDashboard } from './components/HomeDashboard';
import { JarvisLogo } from './components/JarvisLogo';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { WhatsNewModal } from './components/WhatsNewModal';
import {
  CURRENT_APP_VERSION,
  OFFICIAL_IDENTITY,
  isVersionNewer,
  type AssistantMode,
  type ChatAttachment,
  type ChatMessage,
  type Conversation,
  type MediaHistoryItem,
  type MemoryItem,
  type NoteProposalPayload,
  type NoteReminderItem,
  type OwnerProfile,
  type PerformanceSetting,
  type ProviderSummary,
  type ReasoningMode,
  type ReleaseNoteRecord,
  type VoiceChoice,
  type WorkspaceTab,
} from './types/jarvis';

const ImageStudioView = lazy(() =>
  import('./components/ImageStudioView').then((m) => ({ default: m.ImageStudioView })),
);
const VideoStudioView = lazy(() =>
  import('./components/VideoStudioView').then((m) => ({ default: m.VideoStudioView })),
);
const NotesRemindersView = lazy(() =>
  import('./components/NotesRemindersView').then((m) => ({ default: m.NotesRemindersView })),
);
const MemoryVaultView = lazy(() =>
  import('./components/MemoryVaultView').then((m) => ({ default: m.MemoryVaultView })),
);
const DownloadsView = lazy(() =>
  import('./components/DownloadsView').then((m) => ({ default: m.DownloadsView })),
);
const ReleaseNotesView = lazy(() =>
  import('./components/ReleaseNotesView').then((m) => ({ default: m.ReleaseNotesView })),
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const AboutView = lazy(() =>
  import('./components/AboutView').then((m) => ({ default: m.AboutView })),
);

const MODE_OPTIONS: Array<{ value: AssistantMode; label: string }> = [
  { value: 'general', label: 'General' },
  { value: 'coding', label: 'Coding' },
  { value: 'research', label: 'Research' },
  { value: 'translate', label: 'Translate' },
  { value: 'voice', label: 'Voice' },
];

const REASONING_OPTIONS: Array<{ value: ReasoningMode; label: string }> = [
  { value: 'quick', label: 'Quick' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'deep', label: 'Deep' },
];

const QUICK_PROMPTS: Array<{ label: string; prompt: string; mode: AssistantMode }> = [
  {
    label: 'Daily Briefing',
    prompt: 'Greet me and outline how we can organize my priorities today.',
    mode: 'general',
  },
  {
    label: 'Banglish Conversation',
    prompt: 'Kemon acho Jarvis? Ajke amar kaj gulo ki vabe plan korte pari?',
    mode: 'general',
  },
  {
    label: 'Code Architecture',
    prompt: 'Design a clean TypeScript retry utility with exponential backoff and AbortController support.',
    mode: 'coding',
  },
  {
    label: 'Web Research',
    prompt: 'Summarize the latest breakthroughs in renewable grid-scale battery storage.',
    mode: 'research',
  },
];

const BANGLISH_REGEX =
  /\b(kemon|acho|achen|ami|tumi|apni|amr|amar|tmr|tomar|korcho|koro|korbo|korchi|korte|bhalo|valo|ekta|hobe|bolen|bolo|chai|kothay|keno|kivabe|dhonnobad|banao|chobi|parbo|lagbe|accha|thik|ache|nai|shuno)\b/i;

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MAX_ATTACHMENTS = 4;

function detectClientLanguage(text: string): 'en' | 'bn' | 'mixed' {
  const bn = (text.match(/[\u0980-\u09FF]/g) || []).length;
  const en = (text.match(/[A-Za-z]/g) || []).length;
  if (bn > 0 && en > 10 && bn < en) return 'mixed';
  if (bn > 0) return 'bn';
  if (BANGLISH_REGEX.test(text)) return 'mixed';
  return 'en';
}

function isTextReadableFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (['application/json', 'application/xml', 'application/javascript'].includes(file.type)) {
    return true;
  }
  return /\.(txt|md|csv|json|ts|tsx|js|jsx|py|html|css|xml|yaml|yml|log|sql|sh|env)$/i.test(
    file.name,
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error(`Unable to read file: ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function TabSuspenseFallback() {
  return (
    <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500 dark:text-slate-400">
      Loading module...
    </div>
  );
}

function JarvisWorkspace() {
  const [darkMode, setDarkMode] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<LocalUser | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [profile, setProfile] = useState<OwnerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [notes, setNotes] = useState<NoteReminderItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [mediaHistory, setMediaHistory] = useState<MediaHistoryItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>(() => {
    if (typeof window === 'undefined') return 'home';
    const path = window.location.pathname.toLowerCase();
    const page = new URLSearchParams(window.location.search).get('page');
    if (path === '/downloads' || page === 'downloads') return 'downloads';
    if (path === '/release-notes' || page === 'release-notes' || page === 'releases') {
      return 'releases';
    }
    return 'home';
  });
  const [latestRelease, setLatestRelease] = useState<ReleaseNoteRecord | null>(null);
  const [serverAppVersion, setServerAppVersion] = useState<string>(CURRENT_APP_VERSION);
  const [lastSeenVersion, setLastSeenVersion] = useState<string>(() => {
    if (typeof window === 'undefined') return CURRENT_APP_VERSION;
    try {
      return window.localStorage.getItem('jarvis_last_seen_release_v1') || CURRENT_APP_VERSION;
    } catch {
      return CURRENT_APP_VERSION;
    }
  });
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mode, setMode] = useState<AssistantMode>('general');
  const [reasoningMode, setReasoningMode] = useState<ReasoningMode>('balanced');
  const [webSearch, setWebSearch] = useState(false);
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'compatible'>('gemini');

  const [performanceSetting, setPerformanceSetting] = useState<PerformanceSetting>(() =>
    loadPerformanceSetting(),
  );
  const resolvedPerfMode = useMemo(
    () => resolvePerformanceMode(performanceSetting),
    [performanceSetting],
  );

  const initialModels = useMemo(() => loadModelPreferences(), []);
  const [fastModel, setFastModel] = useState(initialModels.fastModel);
  const [deepModel, setDeepModel] = useState(initialModels.deepModel);

  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [optimisticUserMsg, setOptimisticUserMsg] = useState<{
    content: string;
    language: 'en' | 'bn' | 'mixed';
  } | null>(null);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingStatus, setStreamingStatus] = useState('');
  const [streamingModel, setStreamingModel] = useState('');
  const [chatError, setChatError] = useState('');
  const [apiDiagnostics, setApiDiagnostics] = useState<{
    connectMs: number | null;
    ttftMs: number | null;
    totalAiMs: number | null;
  }>({ connectMs: null, ttftMs: null, totalAiMs: null });
  const [pendingNoteProposals, setPendingNoteProposals] = useState<
    Record<string, NoteProposalPayload>
  >({});

  const [threadSearch, setThreadSearch] = useState('');
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const lastSubmitRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const deltaRafRef = useRef<number | null>(null);
  const pendingDeltaRef = useRef('');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    fetchReleaseNotes()
      .then((res) => {
        if (!active) return;
        setLatestRelease(res.latest);
        if (res.currentAppVersion) {
          setServerAppVersion(res.currentAppVersion);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const markReleaseSeen = useCallback((version: string) => {
    if (!version) return;
    setLastSeenVersion(version);
    try {
      window.localStorage.setItem('jarvis_last_seen_release_v1', version);
    } catch {
      // ignore storage errors
    }
  }, []);

  const hasNewerRelease = Boolean(
    latestRelease && isVersionNewer(latestRelease.version, serverAppVersion),
  );
  const hasUnseenUpdate = Boolean(
    hasNewerRelease && latestRelease && lastSeenVersion !== latestRelease.version,
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(null, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setMemories([]);
        setNotes([]);
        setConversations([]);
        setMediaHistory([]);
        setMessages([]);
        setActiveConvId(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    setProfileLoading(true);
    Promise.all([fetchOwnerProfile(user.uid), fetchProviders(false).catch(() => [])])
      .then(([loadedProfile, loadedProviders]) => {
        if (!active) return;
        setProfile(loadedProfile);
        setProviders(loadedProviders);
      })
      .catch((err) => {
        if (!active) return;
        setChatError(err instanceof Error ? err.message : 'Failed to load profile.');
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !profile?.onboardingComplete) return;
    const unsubMem = subscribeMemories(user.uid, setMemories, (err) => {
      setChatError(err.message);
    });
    const unsubNotes = subscribeNotes(user.uid, setNotes, (err) => {
      setChatError(err.message);
    });
    const unsubConv = subscribeConversations(
      user.uid,
      (list) => {
        setConversations(list);
        setActiveConvId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => {
        setChatError(err.message);
      },
    );
    const unsubMedia = subscribeMediaHistory(user.uid, setMediaHistory, (err) => {
      setChatError(err.message);
    });
    return () => {
      unsubMem();
      unsubNotes();
      unsubConv();
      unsubMedia();
    };
  }, [authReady, user, profile?.onboardingComplete]);

  useEffect(() => {
    if (!authReady || !user || !profile?.onboardingComplete || !activeConvId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeMessages(user.uid, activeConvId, setMessages, (err) => {
      setChatError(err.message);
    });
    return unsub;
  }, [authReady, user, profile?.onboardingComplete, activeConvId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: resolvedPerfMode === 'low' ? 'auto' : 'smooth',
    });
  }, [messages.length, sending, streamingContent, resolvedPerfMode]);

  const sendMessageRef = useRef<(text: string, fromVoice?: boolean) => Promise<void>>(
    async () => {},
  );

  const voice = useVoiceAssistant({
    assistantName: profile?.assistantName || 'JARVIS',
    preferredTitle: profile?.preferredTitle || 'Sir',
    primaryLanguage: profile?.primaryLanguage || 'auto',
    voiceName: profile?.voiceName || 'Charon',
    speakingRate: profile?.speakingRate || 1.0,
    onFinalTranscript: async (spokenText) => {
      await sendMessageRef.current(spokenText, true);
    },
  });

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId],
  );

  const filteredConversations = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) =>
      `${c.title} ${c.lastMessagePreview} ${c.mode}`.toLowerCase().includes(q),
    );
  }, [conversations, threadSearch]);

  const filteredMessages = useMemo(() => {
    const q = messageSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, messageSearchQuery]);

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (!fileList.length) return;

    setChatError('');
    const nextBatch: ChatAttachment[] = [];

    for (const file of fileList) {
      if (attachments.length + nextBatch.length >= MAX_ATTACHMENTS) {
        setChatError(`Maximum ${MAX_ATTACHMENTS} files can be attached per message.`);
        break;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setChatError(`${file.name} exceeds the 8 MB per-file limit.`);
        continue;
      }

      try {
        if (isTextReadableFile(file) && file.size <= 240_000) {
          const textContent = await file.text();
          nextBatch.push({
            name: file.name,
            mimeType: file.type || 'text/plain',
            sizeBytes: file.size,
            textContent,
          });
        } else if (file.type.startsWith('image/') || file.type === 'application/pdf') {
          const dataBase64 = await fileToBase64(file);
          nextBatch.push({
            name: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            dataBase64,
            previewUrl: file.type.startsWith('image/')
              ? `data:${file.type};base64,${dataBase64}`
              : undefined,
          });
        } else {
          setChatError(
            `${file.name}: supported files include images, PDFs, code files, CSV, JSON, Markdown, and text documents.`,
          );
        }
      } catch (err) {
        setChatError(err instanceof Error ? err.message : `Unable to load ${file.name}`);
      }
    }

    if (nextBatch.length > 0) {
      setAttachments((prev) => [...prev, ...nextBatch]);
    }
  };

  const handleRemoveAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCancelStream = () => {
    streamAbortRef.current?.abort();
    voice.stopSpeaking();
  };

  const handleSendMessage = useCallback(
    async (rawText: string, fromVoice = false) => {
      const trimmed = rawText.trim();
      const activeAttachments = attachments;
      if ((!trimmed && activeAttachments.length === 0) || !user || !profile) return;

      // Instant local command execution (<1ms, zero API latency)
      if (activeAttachments.length === 0) {
        const localCmd = classifyLocalCommand(trimmed);
        if (localCmd) {
          setDraft('');
          setChatError('');
          if (localCmd.type === 'stop_speaking') {
            voice.stopSpeaking();
            streamAbortRef.current?.abort();
            return;
          }
          if (localCmd.type === 'navigate_tab') {
            setWorkspaceTab(localCmd.tab);
            setSidebarOpen(false);
          } else if (localCmd.type === 'new_chat') {
            const id = await createConversation(user.uid, 'New Conversation', mode);
            setActiveConvId(id);
            setWorkspaceTab('chat');
            setSidebarOpen(false);
          } else if (localCmd.type === 'set_theme') {
            setDarkMode(localCmd.dark);
          } else if (localCmd.type === 'set_web_search') {
            setWebSearch(localCmd.enabled);
          } else if (localCmd.type === 'set_voice_lang') {
            voice.setVoiceLanguage(localCmd.lang);
          } else if (localCmd.type === 'set_mode') {
            setMode(localCmd.mode);
            setWorkspaceTab('chat');
          }

          if (fromVoice && localCmd.spokenFeedback) {
            void voice.speakText(
              localCmd.spokenFeedback,
              detectClientLanguage(localCmd.spokenFeedback),
            );
          } else {
            voice.setStatus(voice.wakeWordEnabled ? 'wake-armed' : 'idle');
          }
          return;
        }
      }

      // Duplicate & concurrent request guard
      const now = Date.now();
      if (inFlightRef.current || sending) return;
      if (
        activeAttachments.length === 0 &&
        lastSubmitRef.current.text === trimmed &&
        now - lastSubmitRef.current.at < 1200
      ) {
        return;
      }

      inFlightRef.current = true;
      lastSubmitRef.current = { text: trimmed, at: now };

      const effectivePrompt =
        trimmed ||
        `Analyze and summarize the attached file${activeAttachments.length > 1 ? 's' : ''}.`;

      voice.stopSpeaking();
      const controller = new AbortController();
      streamAbortRef.current = controller;

      const attachmentNote =
        activeAttachments.length > 0
          ? `\n\n[Attached files: ${activeAttachments.map((a) => a.name).join(', ')}]`
          : '';
      const displayUserContent = `${effectivePrompt}${attachmentNote}`;
      const userLang = detectClientLanguage(effectivePrompt);

      setWorkspaceTab('chat');
      setSending(true);
      setChatError('');
      setDraft('');
      setAttachments([]);
      setOptimisticUserMsg({ content: displayUserContent, language: userLang });
      setStreamingContent('');
      setStreamingStatus('Connecting...');
      setStreamingModel('');
      voice.setStatus('thinking');

      let latestPartialText = '';
      const shouldAutoSpeak = fromVoice || (voice.autoSpeakReplies && mode === 'voice');
      let ttsStarted = false;
      let spokenCursor = 0;

      const existingConvId = activeConvId;
      const snapshotHistory = messages.slice(-14).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const initialBaseCount = existingConvId
        ? Math.max(messages.length, activeConversation?.messageCount ?? 0)
        : 0;

      // Launch Firestore write concurrently — NEVER block AI streaming on database latency
      const persistUserPromise = (async () => {
        let convId = existingConvId;
        let baseCount = initialBaseCount;
        if (!convId) {
          const autoTitle = effectivePrompt.slice(0, 60) || 'New Conversation';
          convId = await createConversation(user.uid, autoTitle, mode);
          setActiveConvId(convId);
          baseCount = 0;
        }
        await addMessage({
          uid: user.uid,
          conversationId: convId,
          role: 'user',
          content: displayUserContent,
          language: userLang,
          reasoningMode,
          nextMessageCount: baseCount + 1,
        });
        return { convId, baseCount };
      })();

      voice.markTurnOrigin(performance.now());
      try {
        const aiResult = await streamChatMessage({
          message: effectivePrompt,
          history: snapshotHistory,
          attachments: activeAttachments,
          profile,
          memories,
          reasoningMode,
          mode,
          webSearch: webSearch || mode === 'research',
          providerId: selectedProvider,
          preferredFastModel: fastModel,
          preferredDeepModel: deepModel,
          signal: controller.signal,
          onMeta: (info) => {
            setStreamingModel(info.modelUsed);
            setStreamingStatus('');
          },
          onStatus: (statusMsg) => {
            setStreamingStatus(statusMsg);
          },
          onTiming: (metrics) => {
            setApiDiagnostics(metrics);
          },
          onDelta: (_delta, accumulated) => {
            latestPartialText = accumulated;
            pendingDeltaRef.current = accumulated;

            // Progressive sentence-by-sentence TTS synthesis while response is still streaming
            if (shouldAutoSpeak) {
              const unspoken = accumulated.slice(spokenCursor);
              const sentenceEndMatch = /[.!?।:](?:\s+)|\n+/.exec(unspoken);
              const checkLen = sentenceEndMatch
                ? sentenceEndMatch.index + sentenceEndMatch[0].length
                : unspoken.length;
              const fenceCount = (
                accumulated.slice(0, spokenCursor + checkLen).match(/```/g) || []
              ).length;

              if (fenceCount % 2 === 0) {
                if (sentenceEndMatch && checkLen >= 8) {
                  const chunk = unspoken.slice(0, checkLen).trim();
                  if (chunk) {
                    if (!ttsStarted) {
                      ttsStarted = true;
                      voice.beginStreamingSpeech(detectClientLanguage(accumulated));
                    }
                    voice.enqueueSpeechSentence(chunk);
                    spokenCursor += checkLen;
                  }
                } else if (unspoken.length >= 115) {
                  const lastBreak = Math.max(
                    unspoken.lastIndexOf(', ', 105),
                    unspoken.lastIndexOf(' ', 105),
                  );
                  const cut = lastBreak > 20 ? lastBreak + 1 : 105;
                  const chunk = unspoken.slice(0, cut).trim();
                  if (chunk) {
                    if (!ttsStarted) {
                      ttsStarted = true;
                      voice.beginStreamingSpeech(detectClientLanguage(accumulated));
                    }
                    voice.enqueueSpeechSentence(chunk);
                    spokenCursor += cut;
                  }
                }
              }
            }

            if (deltaRafRef.current === null) {
              deltaRafRef.current = requestAnimationFrame(() => {
                deltaRafRef.current = null;
                setStreamingContent(pendingDeltaRef.current);
                setStreamingStatus('');
              });
            }
          },
        });

        if (deltaRafRef.current !== null) {
          cancelAnimationFrame(deltaRafRef.current);
          deltaRafRef.current = null;
        }

        // Flush remaining speech IMMEDIATELY before waiting on Firestore writes
        if (shouldAutoSpeak) {
          if (!ttsStarted) {
            void voice.speakText(aiResult.reply, aiResult.language);
          } else {
            const remaining = aiResult.reply.slice(spokenCursor).trim();
            if (remaining) {
              voice.enqueueSpeechSentence(remaining);
            }
            voice.finishStreamingSpeech();
          }
        } else {
          voice.setStatus(voice.wakeWordEnabled ? 'wake-armed' : 'idle');
        }

        const { convId, baseCount } = await persistUserPromise;
        const savedAssistantId = await addMessage({
          uid: user.uid,
          conversationId: convId,
          role: 'assistant',
          content: aiResult.reply,
          language: aiResult.language,
          reasoningMode,
          citations: aiResult.citations,
          memoryProposal: aiResult.memoryProposal,
          nextMessageCount: baseCount + 2,
        });

        if (aiResult.noteProposal && savedAssistantId) {
          setPendingNoteProposals((prev) => ({
            ...prev,
            [savedAssistantId]: aiResult.noteProposal!,
          }));
        }

        setOptimisticUserMsg(null);
        setStreamingContent('');
        setStreamingStatus('');
        setStreamingModel('');
      } catch (err) {
        if (deltaRafRef.current !== null) {
          cancelAnimationFrame(deltaRafRef.current);
          deltaRafRef.current = null;
        }
        const isAborted = err instanceof DOMException && err.name === 'AbortError';
        const persisted = await persistUserPromise.catch(() => null);
        if (isAborted) {
          voice.stopSpeaking();
          if (persisted?.convId && latestPartialText.trim()) {
            await addMessage({
              uid: user.uid,
              conversationId: persisted.convId,
              role: 'assistant',
              content: `${latestPartialText.trim()}\n\n*(Response stopped)*`,
              language: detectClientLanguage(latestPartialText),
              reasoningMode,
              nextMessageCount: persisted.baseCount + 2,
            }).catch(() => {});
          }
          voice.setStatus(voice.wakeWordEnabled ? 'wake-armed' : 'idle');
        } else {
          voice.stopSpeaking();
          voice.setStatus(voice.wakeWordEnabled ? 'wake-armed' : 'idle');
          setChatError(err instanceof Error ? err.message : 'Unable to reach JARVIS.');
        }
      } finally {
        inFlightRef.current = false;
        streamAbortRef.current = null;
        setSending(false);
        setOptimisticUserMsg(null);
        setStreamingContent('');
        setStreamingStatus('');
      }
    },
    [
      activeConvId,
      activeConversation?.messageCount,
      attachments,
      deepModel,
      fastModel,
      memories,
      messages,
      mode,
      profile,
      reasoningMode,
      selectedProvider,
      sending,
      user,
      voice,
      webSearch,
    ],
  );

  sendMessageRef.current = handleSendMessage;

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sending) {
          handleCancelStream();
        } else if (voice.status === 'speaking') {
          voice.stopSpeaking();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sending, voice]);

  const handleSignIn = async (email: string, password: string) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not complete.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignUp = async (email: string, password: string, displayName: string) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      await signUpWithEmail(email, password, displayName);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Account creation could not complete.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCompleteOnboarding = async (data: {
    displayName: string;
    preferredTitle: string;
    assistantName: string;
    primaryLanguage: 'auto' | 'en' | 'bn';
    voiceGender: 'male' | 'neutral';
    voiceName: VoiceChoice;
    speakingRate: number;
    ownerBio: string;
  }) => {
    if (!user) return;
    const saved = await createOwnerProfile(user.uid, user.email || 'owner@jarvis.local', {
      ...data,
      onboardingComplete: true,
    });
    setProfile(saved);
    const convId = await createConversation(user.uid, 'Initial Briefing', 'general');
    setActiveConvId(convId);
  };

  const handleSaveProfile = async (patch: Partial<OwnerProfile>) => {
    if (!user || !profile) return;
    await updateOwnerProfile(user.uid, patch);
    setProfile({ ...profile, ...patch });
  };

  const handleNewConversation = async () => {
    if (!user) return;
    const id = await createConversation(user.uid, 'New Conversation', mode);
    setActiveConvId(id);
    setWorkspaceTab('chat');
    setSidebarOpen(false);
  };

  const handleDeleteConversation = async (convId: string) => {
    if (!user) return;
    await deleteConversation(user.uid, convId);
    if (activeConvId === convId) {
      setActiveConvId(null);
    }
  };

  const handleApproveMemoryProposal = async (msg: ChatMessage) => {
    if (!user || !activeConvId || !msg.memoryProposal) return;
    await createMemory(user.uid, {
      content: msg.memoryProposal,
      category: 'preference',
      importance: 'normal',
      source: 'assistant_approved',
      pinned: false,
    });
    await clearMessageMemoryProposal(user.uid, activeConvId, msg.id);
  };

  const handleDismissMemoryProposal = async (msg: ChatMessage) => {
    if (!user || !activeConvId) return;
    await clearMessageMemoryProposal(user.uid, activeConvId, msg.id);
  };

  const handleApproveNoteProposal = async (msgId: string) => {
    const proposal = pendingNoteProposals[msgId];
    if (!user || !proposal) return;
    await createNote(user.uid, {
      kind: proposal.kind,
      title: proposal.title,
      content: proposal.content,
      dueAt: proposal.dueAt,
    });
    setPendingNoteProposals((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });
  };

  const handleDismissNoteProposal = (msgId: string) => {
    setPendingNoteProposals((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    void handleSendMessage(draft, false);
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage(draft, false);
    }
  };

  const handleChangePerformance = (setting: PerformanceSetting) => {
    setPerformanceSetting(setting);
    savePerformanceSetting(setting);
  };

  const handleChangeModels = (fast: string, deep: string) => {
    setFastModel(fast);
    setDeepModel(deep);
    saveModelPreferences(fast, deep);
  };

  const handleRefreshProviders = async () => {
    const fresh = await fetchProviders(true);
    setProviders(fresh);
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen jarvis-canvas text-slate-900 dark:text-slate-100 flex items-center justify-center">
        <div className="flex flex-col items-center gap-5">
          <AcousticCore
            status="thinking"
            audioLevel={0.3}
            size="lg"
            performanceMode={resolvedPerfMode}
          />
          <p className="text-sm text-slate-500 dark:text-slate-400 tracking-wide">
            Initializing JARVIS...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
        loading={authLoading}
        error={authError}
      />
    );
  }

  if (!profile || !profile.onboardingComplete) {
    return (
      <OwnerOnboarding
        defaultName={user.displayName || ''}
        email={user.email || ''}
        onComplete={handleCompleteOnboarding}
        onPreviewVoice={(v, rate) => {
          void voice.speakText(
            `Good day. I am JARVIS, your personal assistant. Speaking speed is ${rate.toFixed(1)}x using ${v}.`,
            'en',
          );
        }}
      />
    );
  }

  const headerTitle =
    workspaceTab === 'home'
      ? 'Command Center'
      : workspaceTab === 'images'
        ? 'Image Studio'
        : workspaceTab === 'videos'
          ? 'Video Studio'
          : workspaceTab === 'notes'
            ? 'Notes & Reminders'
            : workspaceTab === 'memory'
              ? 'Memory Vault'
              : workspaceTab === 'downloads'
                ? 'Download JARVIS'
                : workspaceTab === 'releases'
                  ? 'Release Notes'
                  : workspaceTab === 'settings'
                    ? 'Owner & Settings'
                    : workspaceTab === 'about'
                      ? 'About JARVIS'
                      : activeConversation?.title || `${profile.assistantName} Workspace`;

  const isListening = voice.status === 'listening';
  const isSpeaking = voice.status === 'speaking';
  const hasVoiceOrChatError = Boolean(voice.voiceError || chatError);

  const navBtnClass = (active: boolean) =>
    `w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-cyan-500/12 dark:bg-cyan-400/12 text-cyan-800 dark:text-cyan-100'
        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-slate-100'
    }`;

  return (
    <div className="h-dvh w-full flex jarvis-canvas text-slate-900 dark:text-slate-100 overflow-hidden">
      {sidebarOpen ? (
        <div
          className="fixed inset-0 bg-[#02040a]/70 backdrop-blur-sm z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[272px] shrink-0 bg-white/92 dark:bg-[#070d18]/90 backdrop-blur-xl border-r border-slate-200/80 dark:border-slate-800/70 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-4 h-16 border-b border-slate-200/80 dark:border-slate-800/70 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('home');
              setSidebarOpen(false);
            }}
            className="inline-flex items-center gap-2.5 text-base font-bold tracking-[0.06em] whitespace-nowrap shrink-0 cursor-pointer text-slate-900 dark:text-slate-100"
          >
            <JarvisLogo size={24} />
            <span>{profile.assistantName}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleNewConversation()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>

        <nav className="p-3 space-y-1 border-b border-slate-200/80 dark:border-slate-800/70">
          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('home');
              setSidebarOpen(false);
            }}
            className={navBtnClass(workspaceTab === 'home')}
          >
            <span className="inline-flex items-center gap-2.5">
              <Home className={`w-4 h-4 shrink-0 ${workspaceTab === 'home' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
              <span>Home</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('chat');
              setSidebarOpen(false);
            }}
            className={navBtnClass(workspaceTab === 'chat')}
          >
            <span className="inline-flex items-center gap-2.5">
              <MessageSquare className={`w-4 h-4 shrink-0 ${workspaceTab === 'chat' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
              <span>Conversations</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('images');
              setSidebarOpen(false);
            }}
            className={navBtnClass(workspaceTab === 'images')}
          >
            <span className="inline-flex items-center gap-2.5">
              <ImageIcon className={`w-4 h-4 shrink-0 ${workspaceTab === 'images' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
              <span>Image Studio</span>
            </span>
            <span className="tabular-nums text-[11px] text-slate-400">
              {mediaHistory.filter((m) => m.type === 'image').length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('videos');
              setSidebarOpen(false);
            }}
            className={navBtnClass(workspaceTab === 'videos')}
          >
            <span className="inline-flex items-center gap-2.5">
              <Film className={`w-4 h-4 shrink-0 ${workspaceTab === 'videos' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
              <span>Video Studio</span>
            </span>
            <span className="tabular-nums text-[11px] text-slate-400">
              {mediaHistory.filter((m) => m.type === 'video').length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('notes');
              setSidebarOpen(false);
            }}
            className={navBtnClass(workspaceTab === 'notes')}
          >
            <span className="inline-flex items-center gap-2.5">
              <Bell className={`w-4 h-4 shrink-0 ${workspaceTab === 'notes' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
              <span>Notes &amp; Reminders</span>
            </span>
            <span className="tabular-nums text-[11px] text-slate-400">
              {notes.filter((n) => !n.completed).length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('memory');
              setSidebarOpen(false);
            }}
            className={navBtnClass(workspaceTab === 'memory')}
          >
            <span className="inline-flex items-center gap-2.5">
              <Brain className={`w-4 h-4 shrink-0 ${workspaceTab === 'memory' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
              <span>Memory Vault</span>
            </span>
            <span className="tabular-nums text-[11px] text-slate-400">{memories.length}</span>
          </button>

          <div className="pt-2 mt-2 border-t border-slate-200/70 dark:border-slate-800/60 space-y-1">
            <button
              type="button"
              onClick={() => {
                setWorkspaceTab('downloads');
                setSidebarOpen(false);
              }}
              className={navBtnClass(workspaceTab === 'downloads')}
            >
              <span className="inline-flex items-center gap-2.5">
                <Download className={`w-4 h-4 shrink-0 ${workspaceTab === 'downloads' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
                <span>Download JARVIS</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setWorkspaceTab('releases');
                setSidebarOpen(false);
              }}
              className={navBtnClass(workspaceTab === 'releases')}
            >
              <span className="inline-flex items-center gap-2.5">
                <Sparkles className={`w-4 h-4 shrink-0 ${workspaceTab === 'releases' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
                <span>Release Notes</span>
              </span>
              {hasUnseenUpdate ? (
                <span
                  className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] shrink-0"
                  aria-label="New update available"
                />
              ) : latestRelease ? (
                <span className="tabular-nums text-[11px] text-slate-400">
                  v{latestRelease.version}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                setWorkspaceTab('settings');
                setSidebarOpen(false);
              }}
              className={navBtnClass(workspaceTab === 'settings')}
            >
              <span className="inline-flex items-center gap-2.5">
                <Settings className={`w-4 h-4 shrink-0 ${workspaceTab === 'settings' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
                <span>Owner &amp; Settings</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setWorkspaceTab('about');
                setSidebarOpen(false);
              }}
              className={navBtnClass(workspaceTab === 'about')}
            >
              <span className="inline-flex items-center gap-2.5">
                <Info className={`w-4 h-4 shrink-0 ${workspaceTab === 'about' ? 'text-cyan-600 dark:text-cyan-300' : ''}`} />
                <span>About</span>
              </span>
            </button>
          </div>
        </nav>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="px-0.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Filter threads..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/80 border border-slate-200/80 dark:border-slate-800/80 text-xs focus:outline-none focus:border-cyan-400/60"
              />
            </div>
          </div>

          <p className="px-2 pt-1 text-[11px] font-medium text-slate-400">
            Recent Threads
          </p>
          {filteredConversations.length === 0 ? (
            <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
              {conversations.length === 0 ? 'No saved threads yet.' : 'No matching threads.'}
            </p>
          ) : (
            <div className="space-y-1">
              {filteredConversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl transition-colors ${
                    activeConvId === conv.id && workspaceTab === 'chat'
                      ? 'bg-cyan-500/12 text-cyan-900 dark:text-cyan-100'
                      : 'hover:bg-slate-200/50 dark:hover:bg-white/[0.04] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConvId(conv.id);
                      setMode(conv.mode);
                      setWorkspaceTab('chat');
                      setSidebarOpen(false);
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <p className="text-xs font-medium truncate">{conv.title}</p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5 tabular-nums">
                      <span className="capitalize">{conv.mode}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{conv.messageCount} msgs</span>
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConversation(conv.id)}
                    title="Delete conversation"
                    aria-label="Delete conversation"
                    className="opacity-65 lg:opacity-0 lg:group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-400 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="relative p-3.5 border-t border-slate-200/80 dark:border-slate-800/70 space-y-2.5">
          <PWAInstallButton />
          {profileMenuOpen ? (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setProfileMenuOpen(false)}
                aria-hidden="true"
              />
              <div
                role="menu"
                className="relative z-20 rounded-xl jarvis-glass-panel border border-cyan-500/25 p-1.5 space-y-0.5 shadow-xl"
              >
                <div className="px-2.5 py-1.5 border-b border-slate-200/70 dark:border-slate-800/70 mb-1">
                  <p className="text-xs font-semibold truncate text-slate-900 dark:text-slate-100">
                    {profile.displayName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {profile.email}
                  </p>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setWorkspaceTab('downloads');
                    setProfileMenuOpen(false);
                    setSidebarOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/12 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Download JARVIS</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setWorkspaceTab('releases');
                    setProfileMenuOpen(false);
                    setSidebarOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 shrink-0 text-cyan-500 dark:text-cyan-300" />
                    <span>Release Notes</span>
                  </span>
                  {hasUnseenUpdate ? (
                    <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
                  ) : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setWorkspaceTab('settings');
                    setProfileMenuOpen(false);
                    setSidebarOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 shrink-0" />
                  <span>Owner &amp; Settings</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setWorkspaceTab('about');
                    setProfileMenuOpen(false);
                    setSidebarOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>About</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    void signOutOwner();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Sign Out</span>
                </button>
              </div>
            </>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((open) => !open)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1.5 -mx-1 rounded-xl hover:bg-slate-200/50 dark:hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate text-slate-900 dark:text-slate-100">
                  {profile.displayName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Owner · {profile.preferredTitle}
                </p>
              </div>
              <ChevronUp
                className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                  profileMenuOpen ? 'rotate-180 text-cyan-400' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              aria-label={darkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              className="p-2 rounded-xl border border-slate-200/80 dark:border-slate-700/70 hover:border-cyan-400/50 hover:bg-slate-100 dark:hover:bg-white/[0.04] transition-colors cursor-pointer shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4 text-cyan-300" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          </div>
        </div>
      </aside>

      <div className="relative flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <RoboticCoreBackdrop
          status={voice.status}
          audioLevel={voice.audioLevel}
          performanceMode={resolvedPerfMode}
          subtle={workspaceTab !== 'home' && workspaceTab !== 'chat'}
          error={hasVoiceOrChatError}
        />

        <header className="relative z-10 h-16 px-4 md:px-6 border-b border-slate-200/75 dark:border-slate-800/65 bg-white/80 dark:bg-[#060b16]/72 backdrop-blur-xl flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold whitespace-nowrap shrink-0 truncate max-w-[240px] text-slate-900 dark:text-slate-100">
                {headerTitle}
              </span>
              {workspaceTab === 'chat' ? (
                <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap shrink-0">
                  · {profile.voiceName} Voice
                </span>
              ) : null}
            </div>
          </div>

          {workspaceTab === 'chat' ? (
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden md:flex items-center gap-0.5 p-1 bg-slate-100/90 dark:bg-[#04070d]/75 border border-slate-200/80 dark:border-slate-800/80 rounded-xl">
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMode(opt.value)}
                    className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === opt.value
                        ? 'bg-white dark:bg-cyan-500/18 text-slate-900 dark:text-cyan-100'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setMessageSearchOpen((open) => !open);
                  if (messageSearchOpen) setMessageSearchQuery('');
                }}
                title="Search messages"
                className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer shrink-0 ${
                  messageSearchOpen
                    ? 'border-cyan-400/60 bg-cyan-500/12 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-cyan-400/40'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setWebSearch((w) => !w)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  webSearch || mode === 'research'
                    ? 'border-cyan-400/60 bg-cyan-500/14 text-cyan-700 dark:text-cyan-200'
                    : 'border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-cyan-400/40'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Web Search</span>
              </button>
            </div>
          ) : null}
        </header>

        {hasUnseenUpdate && latestRelease && !updateBannerDismissed && workspaceTab !== 'releases' ? (
          <div className="relative z-10 px-4 md:px-6 py-2.5 border-b border-cyan-500/30 bg-cyan-500/10 dark:bg-cyan-500/[0.08] backdrop-blur-md flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0 text-xs">
              <Sparkles className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-300 shrink-0" />
              <p className="text-slate-800 dark:text-slate-100 truncate">
                <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                  New Update v{latestRelease.version}
                </span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span>{latestRelease.title}</span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setWhatsNewOpen(true)}
                className="px-3 py-1 rounded-lg border border-cyan-500/40 bg-white/70 dark:bg-[#081221]/80 hover:bg-cyan-500/15 text-xs font-semibold text-cyan-800 dark:text-cyan-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                What&apos;s New
              </button>
              {latestRelease.hasRealUpdateUrl ? (
                <a
                  href={latestRelease.resolvedDownloadUrl}
                  target={latestRelease.resolvedDownloadUrl.startsWith('http') ? '_blank' : undefined}
                  rel={
                    latestRelease.resolvedDownloadUrl.startsWith('http')
                      ? 'noopener noreferrer'
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {latestRelease.resolvedDownloadUrl.startsWith('http') ? (
                    <ExternalLink className="w-3 h-3" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  {latestRelease.resolvedDownloadLabel || 'Update'}
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setUpdateBannerDismissed(true);
                  markReleaseSeen(latestRelease.version);
                }}
                title="Dismiss update notification"
                aria-label="Dismiss update notification"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        <div className="relative z-10 flex-1 flex flex-col min-h-0 overflow-hidden">
          <Suspense fallback={<TabSuspenseFallback />}>
          {workspaceTab === 'home' ? (
            <HomeDashboard
              profile={profile}
              conversations={conversations}
              memoryCount={memories.length}
              activeNoteCount={notes.filter((n) => !n.completed).length}
              voiceStatus={voice.status}
              audioLevel={voice.audioLevel}
              interimTranscript={voice.interimTranscript}
              wakeNotice={voice.wakeNotice}
              wakeWordEnabled={voice.wakeWordEnabled}
              voiceError={voice.voiceError}
              performanceMode={resolvedPerfMode}
              onToggleVoice={voice.toggleVoiceCapture}
              onStopSpeaking={voice.stopSpeaking}
              onSubmitPrompt={(promptText) => {
                setWorkspaceTab('chat');
                void handleSendMessage(promptText, false);
              }}
              onNewConversation={() => void handleNewConversation()}
              onOpenConversation={(conv) => {
                setActiveConvId(conv.id);
                setMode(conv.mode);
                setWorkspaceTab('chat');
              }}
              onNavigateTab={(tab) => setWorkspaceTab(tab)}
            />
          ) : workspaceTab === 'images' ? (
            <ImageStudioView
              history={mediaHistory}
              onSaveHistory={async (item) => {
                await saveMediaHistoryItem(user.uid, item);
              }}
              onDeleteHistory={async (id) => {
                await deleteMediaHistoryItem(user.uid, id);
              }}
            />
          ) : workspaceTab === 'videos' ? (
            <VideoStudioView
              history={mediaHistory}
              onSaveHistory={async (item) => {
                await saveMediaHistoryItem(user.uid, item);
              }}
              onDeleteHistory={async (id) => {
                await deleteMediaHistoryItem(user.uid, id);
              }}
            />
          ) : workspaceTab === 'notes' ? (
            <NotesRemindersView
              notes={notes}
              onCreateNote={async (input) => {
                await createNote(user.uid, input);
              }}
              onUpdateNote={async (id, patch) => {
                await updateNote(user.uid, id, patch);
              }}
              onDeleteNote={async (id) => {
                await deleteNote(user.uid, id);
              }}
            />
          ) : workspaceTab === 'downloads' ? (
            <DownloadsView
              isAuthenticated
              onOpenWebApp={() => setWorkspaceTab('home')}
              onOpenReleaseNotes={() => setWorkspaceTab('releases')}
            />
          ) : workspaceTab === 'releases' ? (
            <ReleaseNotesView
              isAuthenticated
              lastSeenVersion={lastSeenVersion}
              onMarkSeen={markReleaseSeen}
              onOpenDownloads={() => setWorkspaceTab('downloads')}
              onReleaseNotesChanged={setLatestRelease}
            />
          ) : workspaceTab === 'memory' ? (
            <MemoryVaultView
              memories={memories}
              onCreateMemory={async (input) => {
                await createMemory(user.uid, { ...input, source: 'explicit' });
              }}
              onUpdateMemory={async (id, patch) => {
                await updateMemory(user.uid, id, patch);
              }}
              onDeleteMemory={async (id) => {
                await deleteMemory(user.uid, id);
              }}
              onExportArchive={() => exportOwnerArchive(profile, memories, conversations)}
            />
          ) : workspaceTab === 'settings' ? (
            <SettingsView
              profile={profile}
              providers={providers}
              selectedProvider={selectedProvider}
              onSelectProvider={setSelectedProvider}
              onRefreshProviders={handleRefreshProviders}
              fastModel={fastModel}
              deepModel={deepModel}
              onChangeModels={handleChangeModels}
              performanceSetting={performanceSetting}
              resolvedPerformanceMode={resolvedPerfMode}
              onChangePerformanceSetting={handleChangePerformance}
              onSaveProfile={handleSaveProfile}
              onPreviewVoice={(v, rate) => {
                void handleSaveProfile({ speakingRate: rate, voiceName: v });
                void voice.speakText(
                  `Hello ${profile.preferredTitle}. This is ${profile.assistantName} speaking at ${rate.toFixed(1)}x speed.`,
                  'en',
                );
              }}
              micPermission={voice.micPermission}
              onRequestMic={voice.requestMicPermission}
              inputEngine={voice.inputEngine}
              onChangeInputEngine={voice.setInputEngine}
              ttsEngine={voice.ttsEngine}
              onChangeTtsEngine={voice.setTtsEngine}
              speechRecognitionSupported={voice.speechRecognitionSupported}
              wakeWordEnabled={voice.wakeWordEnabled}
              onChangeWakeWordEnabled={voice.setWakeWordEnabled}
              autoFollowUp={voice.autoFollowUp}
              onChangeAutoFollowUp={voice.setAutoFollowUp}
              wakeGreeting={voice.wakeGreeting}
              onChangeWakeGreeting={voice.setWakeGreeting}
              isTabHidden={voice.isTabHidden}
              diagnostics={{
                micToTranscriptMs: voice.diagnostics.micToTranscriptMs,
                connectMs: apiDiagnostics.connectMs,
                ttftMs: apiDiagnostics.ttftMs,
                totalAiMs: apiDiagnostics.totalAiMs,
                firstAudioMs: voice.diagnostics.firstAudioMs,
                totalSpeakMs: voice.diagnostics.totalSpeakMs,
                ttsEngineUsed: voice.diagnostics.ttsEngineUsed,
              }}
              onOpenDownloads={() => setWorkspaceTab('downloads')}
              onOpenReleaseNotes={() => setWorkspaceTab('releases')}
              onSignOut={signOutOwner}
            />
          ) : workspaceTab === 'about' ? (
            <AboutView
              onOpenDownloads={() => setWorkspaceTab('downloads')}
              onOpenReleaseNotes={() => setWorkspaceTab('releases')}
            />
          ) : (
            <div className="relative z-10 flex-1 flex flex-col min-h-0 animate-jarvis-enter">
              {/* Sleek Translucent Voice Control Strip */}
              <div className="px-4 md:px-6 py-2.5 border-b border-slate-200/70 dark:border-slate-800/60 bg-white/55 dark:bg-[#060b16]/55 backdrop-blur-md flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <AcousticCore
                    status={voice.status}
                    audioLevel={voice.audioLevel}
                    size="sm"
                    performanceMode={resolvedPerfMode}
                    generating={sending}
                    error={Boolean(voice.voiceError)}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                      {voice.wakeNotice
                        ? voice.wakeNotice
                        : isListening
                          ? voice.interimTranscript ||
                            (voice.inFollowUpWindow
                              ? 'Follow-up ready — speak naturally...'
                              : 'Listening to you...')
                          : voice.status === 'transcribing'
                            ? 'Transcribing speech...'
                            : voice.status === 'thinking'
                              ? `${profile.assistantName} is thinking...`
                              : isSpeaking
                                ? `${profile.assistantName} is speaking...`
                                : voice.wakeWordEnabled && voice.isTabHidden
                                  ? 'Wake word paused while tab is backgrounded'
                                  : voice.status === 'wake-armed'
                                    ? `Always-ready · Say "Hey ${profile.assistantName}"`
                                    : `Ready · ${profile.preferredTitle}`}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {voice.micPermission === 'denied'
                        ? 'Microphone blocked in browser settings'
                        : voice.status === 'wake-armed'
                          ? 'On-session wake detection · Never records silently'
                          : `${voice.inputEngine === 'live' ? 'Live Speech' : 'Studio Audio'} · ${voice.ttsEngine === 'neural' ? profile.voiceName : 'Local Voice'} · ${profile.speakingRate.toFixed(2)}x`}
                    </p>
                  </div>
                  <VoiceWaveform
                    active={isListening || isSpeaking}
                    audioLevel={voice.audioLevel}
                    speaking={isSpeaking}
                    performanceMode={resolvedPerfMode}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isSpeaking ? (
                    <button
                      type="button"
                      onClick={voice.stopSpeaking}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop Speaking
                    </button>
                  ) : null}

                  <select
                    aria-label="Voice Recognition Language"
                    value={voice.voiceLanguage}
                    onChange={(e) => voice.setVoiceLanguage(e.target.value as VoiceLanguageMode)}
                    className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#0a1222]/90 border border-slate-200/80 dark:border-slate-700/70 text-xs"
                  >
                    <option value="auto">Auto Voice</option>
                    <option value="en">English Voice</option>
                    <option value="bn">Bangla Voice (বাংলা)</option>
                  </select>

                  <label className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 px-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={voice.continuousVoice}
                      onChange={(e) => voice.setContinuousVoice(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    <span>Voice Loop</span>
                  </label>

                  {voice.speechRecognitionSupported ? (
                    <label className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 px-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={voice.wakeWordEnabled}
                        onChange={(e) => voice.setWakeWordEnabled(e.target.checked)}
                        className="accent-cyan-400"
                      />
                      <span>Wake Word</span>
                    </label>
                  ) : null}

                  <select
                    aria-label="Speaking Speed"
                    value={profile.speakingRate}
                    onChange={(e) =>
                      void handleSaveProfile({ speakingRate: Number(e.target.value) })
                    }
                    className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#0a1222]/90 border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono tabular-nums"
                  >
                    <option value={0.85}>0.85x</option>
                    <option value={1}>1.00x</option>
                    <option value={1.15}>1.15x</option>
                    <option value={1.3}>1.30x</option>
                  </select>
                </div>

                {/* Mobile / Compact Mode Switcher */}
                <div className="flex md:hidden w-full items-center gap-1 overflow-x-auto pb-0.5 pt-0.5">
                  {MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setMode(opt.value)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        mode === opt.value
                          ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-800 dark:text-cyan-100'
                          : 'border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {messageSearchOpen ? (
                <div className="px-4 md:px-6 py-2.5 border-b border-slate-200/75 dark:border-slate-800/70 bg-white/85 dark:bg-[#080e1a]/88 backdrop-blur-md flex items-center gap-3 shrink-0">
                  <Search className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <input
                    type="search"
                    autoFocus
                    value={messageSearchQuery}
                    onChange={(e) => setMessageSearchQuery(e.target.value)}
                    placeholder="Search messages inside this conversation..."
                    className="flex-1 bg-transparent text-xs focus:outline-none"
                  />
                  {messageSearchQuery ? (
                    <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                      {filteredMessages.length} match{filteredMessages.length === 1 ? '' : 'es'}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setMessageSearchQuery('');
                      setMessageSearchOpen(false);
                    }}
                    className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : null}

              {voice.voiceError ? (
                <div className="px-4 md:px-6 py-2 bg-rose-500/12 border-b border-rose-500/25 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
                  <span>{voice.voiceError}</span>
                  <button
                    type="button"
                    onClick={() => voice.setVoiceError('')}
                    className="p-1 hover:opacity-75 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : null}

              {/* Spatial Message Feed */}
              <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 md:py-8">
                <div className="max-w-3xl mx-auto space-y-6">
                  {messages.length === 0 && !sending ? (
                    <div className="py-6 md:py-10 space-y-8">
                      <div className="flex flex-col items-center text-center space-y-4">
                        <AcousticCore
                          status={voice.status}
                          audioLevel={voice.audioLevel}
                          size="hero"
                          performanceMode={resolvedPerfMode}
                          error={hasVoiceOrChatError}
                        />
                        <div className="space-y-1.5">
                          <h2 className="text-2xl md:text-3xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
                            At your service, {profile.preferredTitle}.
                          </h2>
                          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg">
                            Speak, type, or attach documents &amp; images in English, Bangla (বাংলা), or
                            Banglish.
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            {OFFICIAL_IDENTITY.CREDIT}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {QUICK_PROMPTS.map((qp) => (
                          <button
                            key={qp.label}
                            type="button"
                            onClick={() => {
                              setMode(qp.mode);
                              void handleSendMessage(qp.prompt, false);
                            }}
                            className="jarvis-glass-panel jarvis-surface-hover text-left p-4 rounded-2xl cursor-pointer space-y-1"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {qp.label}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                              {qp.prompt}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    filteredMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[92%] md:max-w-[85%] rounded-2xl px-5 py-4 ${
                            msg.role === 'user'
                              ? 'bg-cyan-600 dark:bg-[#0e2a47]/92 border border-cyan-500/20 dark:border-cyan-400/25 text-white dark:text-slate-50'
                              : 'jarvis-glass-panel'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4 mb-2 text-[11px]">
                            <span
                              className={`font-medium ${
                                msg.role === 'user'
                                  ? 'text-cyan-50/85 dark:text-cyan-200/80'
                                  : 'text-slate-500 dark:text-cyan-300/75'
                              }`}
                            >
                              {msg.role === 'user' ? profile.displayName : profile.assistantName}
                              {' · '}
                              {msg.language === 'bn'
                                ? 'Bangla'
                                : msg.language === 'mixed'
                                  ? 'Bangla/English'
                                  : 'English'}
                              {msg.role === 'assistant' ? ` · ${msg.reasoningMode}` : ''}
                            </span>

                            {msg.role === 'assistant' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void voice.speakText(
                                    msg.content,
                                    (msg.language as 'en' | 'bn' | 'mixed') || 'en',
                                  )
                                }
                                title="Read Aloud"
                                className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-cyan-500 dark:hover:text-cyan-300 transition-colors cursor-pointer"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>Speak</span>
                              </button>
                            ) : null}
                          </div>

                          {msg.role === 'user' ? (
                            <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                          ) : (
                            <MarkdownRenderer content={msg.content} />
                          )}

                          {msg.citationUrls && msg.citationUrls.length > 0 ? (
                            <div className="mt-3.5 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 space-y-1.5">
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Sources
                              </p>
                              <div className="flex flex-wrap gap-x-4 gap-y-1">
                                {msg.citationUrls
                                  .map((url, idx) => ({
                                    url: url.trim(),
                                    title: msg.citationTitles?.[idx] || url,
                                    idx,
                                  }))
                                  .filter(
                                    ({ url }) =>
                                      url.startsWith('https://') || url.startsWith('http://'),
                                  )
                                  .map(({ url, title, idx }) => (
                                    <a
                                      key={`${msg.id}_cit_${idx}`}
                                      href={url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-xs text-cyan-700 dark:text-cyan-300 hover:underline max-w-[260px] truncate"
                                    >
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{title}</span>
                                    </a>
                                  ))}
                              </div>
                            </div>
                          ) : null}
                        </div>

                        {msg.role === 'assistant' && msg.memoryProposal ? (
                          <div className="mt-2.5 max-w-[85%] rounded-xl jarvis-glass-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <BookmarkPlus className="w-4 h-4 text-cyan-500 mt-0.5 shrink-0" />
                              <div className="text-xs">
                                <span className="font-medium text-slate-800 dark:text-slate-100">
                                  Save to Memory Vault?
                                </span>
                                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                                  “{msg.memoryProposal}”
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleApproveMemoryProposal(msg)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                Remember
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDismissMemoryProposal(msg)}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-200/70 dark:hover:bg-white/[0.05] cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {msg.role === 'assistant' && pendingNoteProposals[msg.id] ? (
                          <div className="mt-2.5 max-w-[85%] rounded-xl jarvis-glass-panel border-cyan-400/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <Bell className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                              <div className="text-xs">
                                <span className="font-medium text-slate-800 dark:text-slate-100">
                                  Save {pendingNoteProposals[msg.id].kind === 'reminder' ? 'Reminder' : 'Note'}?
                                </span>
                                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                                  {pendingNoteProposals[msg.id].title}
                                  {pendingNoteProposals[msg.id].dueAt
                                    ? ` · ${pendingNoteProposals[msg.id].dueAt}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleApproveNoteProposal(msg.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 text-white dark:text-[#04070d] text-xs font-semibold cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDismissNoteProposal(msg.id)}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-200/70 dark:hover:bg-white/[0.05] cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}

                  {/* Instant Optimistic User Message */}
                  {optimisticUserMsg &&
                  filteredMessages[filteredMessages.length - 1]?.content !== optimisticUserMsg.content ? (
                    <div className="flex flex-col items-end">
                      <div className="max-w-[92%] md:max-w-[85%] rounded-2xl px-5 py-4 bg-cyan-600 dark:bg-[#0e2a47]/92 border border-cyan-500/20 dark:border-cyan-400/25 text-white dark:text-slate-50">
                        <div className="flex items-center justify-between gap-4 mb-2 text-[11px] opacity-80">
                          <span className="font-medium">
                            {profile.displayName}
                            {' · '}
                            {optimisticUserMsg.language === 'bn'
                              ? 'Bangla'
                              : optimisticUserMsg.language === 'mixed'
                                ? 'Bangla/English'
                                : 'English'}
                          </span>
                        </div>
                        <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                          {optimisticUserMsg.content}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* Live Token Streaming Assistant Response */}
                  {sending ? (
                    <div className="flex flex-col items-start">
                      <div className="max-w-[92%] md:max-w-[85%] rounded-2xl px-5 py-4 jarvis-glass-panel border-cyan-400/35">
                        <div className="flex items-center justify-between gap-4 mb-2 text-[11px] text-cyan-700 dark:text-cyan-300">
                          <span className="font-medium">
                            {profile.assistantName}
                            {streamingModel ? ` · ${streamingModel}` : ''}
                          </span>
                          <span>{streamingStatus || 'Streaming...'}</span>
                        </div>
                        {streamingContent ? (
                          <MarkdownRenderer content={streamingContent} />
                        ) : (
                          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 py-1">
                            <AcousticCore
                              status="thinking"
                              audioLevel={0.48}
                              size="sm"
                              performanceMode={resolvedPerfMode}
                              generating
                            />
                            <span>{streamingStatus || `${profile.assistantName} is thinking...`}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {chatError ? (
                    <div className="p-4 rounded-xl border border-rose-400/40 bg-rose-500/10 text-sm text-rose-700 dark:text-rose-300">
                      {chatError}
                    </div>
                  ) : null}

                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Spatial Glass Composer & Electric Cyan Voice Dock */}
              <div className="px-4 md:px-8 py-4 border-t border-slate-200/70 dark:border-slate-800/60 bg-white/75 dark:bg-[#060b16]/76 backdrop-blur-xl shrink-0">
                <form onSubmit={handleSubmitForm} className="max-w-3xl mx-auto space-y-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.xml,.yaml,.yml,.log"
                    onChange={(e) => void handleFilesSelected(e)}
                    className="hidden"
                  />

                  {attachments.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pb-1">
                      {attachments.map((att, idx) => (
                        <div
                          key={`${att.name}-${idx}`}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0a1222] border border-slate-200/80 dark:border-slate-800 text-xs max-w-[230px]"
                        >
                          {att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="w-5 h-5 rounded object-cover shrink-0"
                            />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          )}
                          <span className="truncate">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(idx)}
                            className="text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                            aria-label={`Remove ${att.name}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {isListening ||
                  isSpeaking ||
                  voice.status === 'wake-armed' ||
                  Boolean(voice.wakeNotice) ||
                  (voice.wakeWordEnabled && voice.isTabHidden) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-cyan-500/10 border border-cyan-400/25 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Mic
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isListening
                              ? 'text-cyan-400'
                              : isSpeaking
                                ? 'text-sky-400'
                                : 'text-cyan-600 dark:text-cyan-300'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {voice.wakeNotice
                              ? voice.wakeNotice
                              : isListening
                                ? voice.interimTranscript ||
                                  (voice.inFollowUpWindow
                                    ? 'Follow-up ready — speak your next question...'
                                    : 'Listening... speak naturally')
                                : isSpeaking
                                  ? `${profile.assistantName} is speaking — say "Hey ${profile.assistantName}" or "Stop" to interrupt`
                                  : voice.isTabHidden
                                    ? 'Background tab detected: browser paused microphone wake-word detection'
                                    : `Say "Hey ${profile.assistantName}", "Hi ${profile.assistantName}", "Hello ${profile.assistantName}", or "${profile.assistantName}"`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isSpeaking ? (
                          <button
                            type="button"
                            onClick={voice.stopSpeaking}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Interrupt
                          </button>
                        ) : voice.status === 'wake-armed' ? (
                          <button
                            type="button"
                            onClick={() => voice.setWakeWordEnabled(false)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/[0.06] text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Pause Wake Word
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <div className="flex items-center gap-2.5">
                    <div className="flex-1 flex items-end gap-1.5 rounded-2xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800/85 focus-within:border-cyan-400/60 transition-colors px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Attach image, PDF, code, or document"
                        className="p-2 rounded-xl text-slate-500 hover:text-cyan-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
                      >
                        <Paperclip className="w-4 h-4" />
                      </button>

                      <textarea
                        rows={1}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={handleTextareaKeyDown}
                        placeholder={
                          isListening
                            ? voice.interimTranscript || 'Listening... speak now'
                            : `Message ${profile.assistantName} in English, বাংলা, or Banglish...`
                        }
                        className="flex-1 py-1.5 px-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none max-h-32"
                      />
                    </div>

                    <div className="relative shrink-0 flex items-center justify-center">
                      {isListening && resolvedPerfMode !== 'low' ? (
                        <span
                          className="absolute inset-0 rounded-full border-2 border-cyan-400 animate-jarvis-mic-ripple pointer-events-none"
                          aria-hidden="true"
                        />
                      ) : null}
                      <button
                        type="button"
                        onClick={voice.toggleVoiceCapture}
                        title={
                          isListening
                            ? voice.inputEngine === 'studio'
                              ? 'Finish & Send Voice'
                              : 'Stop Listening'
                            : isSpeaking
                              ? 'Interrupt & Speak'
                              : 'Talk to JARVIS'
                        }
                        aria-label="Voice Microphone"
                        className={`relative w-11 h-11 rounded-full border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                          isListening
                            ? 'border-cyan-300 bg-cyan-400 text-[#04070d] shadow-[0_0_24px_rgba(34,211,238,0.7)]'
                            : isSpeaking
                              ? 'border-cyan-400 bg-cyan-950/75 text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.48)]'
                              : 'border-cyan-500/50 bg-white dark:bg-[#0a1222] text-cyan-700 dark:text-cyan-300 hover:border-cyan-400 hover:shadow-[0_0_16px_rgba(34,211,238,0.3)]'
                        }`}
                      >
                        {isListening ? (
                          <MicOff className="w-5 h-5" />
                        ) : (
                          <Mic className="w-5 h-5" />
                        )}
                      </button>
                    </div>

                    {sending ? (
                      <button
                        type="button"
                        onClick={handleCancelStream}
                        title="Stop Generating"
                        className="h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span className="hidden sm:inline">Stop</span>
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!draft.trim() && attachments.length === 0}
                        className="h-11 px-4 rounded-xl bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-40 text-white dark:text-[#04070d] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                      >
                        <Send className="w-4 h-4" />
                        <span className="hidden sm:inline">Send</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-0.5 p-0.5 bg-slate-100/90 dark:bg-[#04070d]/80 border border-slate-200/80 dark:border-slate-800/80 rounded-xl">
                      {REASONING_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setReasoningMode(opt.value)}
                          className={`px-3 py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                            reasoningMode === opt.value
                              ? 'bg-white dark:bg-cyan-500/18 text-slate-900 dark:text-cyan-100'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={voice.autoSpeakReplies}
                        onChange={(e) => voice.setAutoSpeakReplies(e.target.checked)}
                        className="accent-cyan-400"
                      />
                      <span>Auto-speak voice replies</span>
                    </label>
                  </div>
                </form>
              </div>
            </div>
          )}
          </Suspense>
        </div>
      </div>
      <OfflineIndicator />
      {whatsNewOpen && latestRelease ? (
        <WhatsNewModal
          release={latestRelease}
          onClose={() => {
            setWhatsNewOpen(false);
            markReleaseSeen(latestRelease.version);
          }}
          onViewAll={() => {
            setWhatsNewOpen(false);
            markReleaseSeen(latestRelease.version);
            setWorkspaceTab('releases');
          }}
        />
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <JarvisWorkspace />
    </ErrorBoundary>
  );
}
