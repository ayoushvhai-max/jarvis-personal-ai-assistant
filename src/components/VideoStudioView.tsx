import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, Film, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import {
  downloadMediaFile,
  fetchMediaBlobUrl,
  pollVideoJob,
  startVideoJob,
} from '../lib/apiClient';
import { AcousticCore } from './AcousticCore';
import type {
  MediaHistoryItem,
  VideoAspectRatio,
  VideoDuration,
  VideoJobStatus,
  VideoResolution,
} from '../types/jarvis';

interface VideoStudioViewProps {
  history: MediaHistoryItem[];
  onSaveHistory: (item: {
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
  }) => Promise<void>;
  onDeleteHistory: (id: string) => Promise<void>;
}

export function VideoStudioView({
  history,
  onSaveHistory,
  onDeleteHistory,
}: VideoStudioViewProps) {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('16:9');
  const [duration, setDuration] = useState<VideoDuration>('8s');
  const [resolution, setResolution] = useState<VideoResolution>('720p');
  const [sourceImage, setSourceImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
    name: string;
  } | null>(null);

  const [activeJob, setActiveJob] = useState<VideoJobStatus | null>(null);
  const [error, setError] = useState('');
  const [blobCache, setBlobCache] = useState<Record<string, string>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const attemptedIdsRef = useRef<Set<string>>(new Set());
  const pollTimerRef = useRef<number | null>(null);

  const videoHistory = useMemo(() => history.filter((h) => h.type === 'video'), [history]);

  useEffect(() => {
    let active = true;
    const missing = videoHistory.filter(
      (item) => !attemptedIdsRef.current.has(item.mediaFileId),
    );
    if (missing.length === 0) return;

    const batch = missing.slice(0, 6);
    for (const item of batch) {
      attemptedIdsRef.current.add(item.mediaFileId);
    }

    Promise.all(
      batch.map(async (item) => {
        try {
          const url = await fetchMediaBlobUrl(item.mediaFileId);
          return { id: item.mediaFileId, url, ok: true as const };
        } catch {
          return { id: item.mediaFileId, url: '', ok: false as const };
        }
      }),
    ).then((results) => {
      if (!active) return;
      const updates: Record<string, string> = {};
      const failures: Record<string, boolean> = {};
      for (const r of results) {
        if (r.ok && r.url) {
          updates[r.id] = r.url;
        } else {
          failures[r.id] = true;
        }
      }
      if (Object.keys(updates).length > 0) {
        setBlobCache((prev) => ({ ...prev, ...updates }));
      }
      if (Object.keys(failures).length > 0) {
        setFailedIds((prev) => ({ ...prev, ...failures }));
      }
    });

    return () => {
      active = false;
    };
  }, [videoHistory]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  const handleSelectImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPEG, or WebP image for image-to-video animation.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      if (base64) {
        setSourceImage({
          base64,
          mimeType: file.type,
          previewUrl: dataUrl,
          name: file.name,
        });
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || (activeJob && activeJob.status !== 'completed' && activeJob.status !== 'failed')) {
      return;
    }

    setError('');
    try {
      const initial = await startVideoJob({
        prompt: prompt.trim(),
        aspectRatio,
        duration,
        resolution,
        sourceImageBase64: sourceImage?.base64,
        sourceImageMimeType: sourceImage?.mimeType,
      });
      setActiveJob(initial);

      if (pollTimerRef.current !== null) {
        clearInterval(pollTimerRef.current);
      }

      pollTimerRef.current = window.setInterval(async () => {
        try {
          const latest = await pollVideoJob(initial.jobId);
          setActiveJob(latest);

          if (latest.status === 'completed' && latest.result) {
            if (pollTimerRef.current !== null) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            const r = latest.result;
            attemptedIdsRef.current.add(r.mediaFileId);
            const url = await fetchMediaBlobUrl(r.mediaFileId).catch(() => '');
            if (url) {
              setBlobCache((prev) => ({ ...prev, [r.mediaFileId]: url }));
            }
            await onSaveHistory({
              type: 'video',
              prompt: r.prompt,
              style: sourceImage ? 'image-to-video' : 'text-to-video',
              aspectRatio: r.aspectRatio,
              resolution: r.resolution,
              duration: r.duration,
              modelUsed: r.modelUsed,
              mimeType: r.mimeType,
              mediaFileId: r.mediaFileId,
              sizeBytes: r.sizeBytes,
            });
          } else if (latest.status === 'failed') {
            if (pollTimerRef.current !== null) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setError(latest.error || 'Video generation failed.');
          }
        } catch (pollErr) {
          if (pollTimerRef.current !== null) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setError(pollErr instanceof Error ? pollErr.message : 'Lost connection to video job.');
        }
      }, 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start video generation.');
    }
  };

  const isRunning = Boolean(
    activeJob &&
      (activeJob.status === 'queued' ||
        activeJob.status === 'generating' ||
        activeJob.status === 'downloading'),
  );

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 animate-jarvis-enter">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="border-b border-slate-200/75 dark:border-slate-800/70 pb-5 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">AI Video Studio</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Generate MP4 videos from text prompts or animate reference images with real-time job progress, playback, and downloads.
            </p>
          </div>
          {isRunning ? (
            <AcousticCore status="thinking" audioLevel={0.5} size="md" performanceMode="high" generating />
          ) : null}
        </div>

        <form
          onSubmit={handleGenerate}
          className="jarvis-glass-panel rounded-2xl p-5 space-y-4"
        >
          <textarea
            rows={3}
            maxLength={2000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the motion, camera movement, and scene (e.g. Smooth aerial drone shot gliding over illuminated rivers at dusk)..."
            className="w-full px-4 py-3 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60 resize-none"
          />

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/70 hover:border-cyan-400/50 text-xs font-medium cursor-pointer transition-colors">
              <ImagePlus className="w-4 h-4 text-cyan-500 dark:text-cyan-300" />
              <span>{sourceImage ? 'Change Reference Image' : 'Optional Reference Image (Image-to-Video)'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleSelectImage}
                className="sr-only"
              />
            </label>

            {sourceImage ? (
              <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100/80 dark:bg-[#04070d]/80 border border-slate-200/80 dark:border-slate-800">
                <img
                  src={sourceImage.previewUrl}
                  alt="Reference frame"
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <span className="text-xs max-w-[160px] truncate">{sourceImage.name}</span>
                <button
                  type="button"
                  onClick={() => setSourceImage(null)}
                  className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                  Aspect Ratio
                </span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as VideoAspectRatio)}
                  className="px-3 py-2 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-xs"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Vertical</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                  Duration
                </span>
                <select
                  value={duration}
                  onChange={(e) => setDuration(e.target.value as VideoDuration)}
                  className="px-3 py-2 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-xs"
                >
                  <option value="5s">5 seconds</option>
                  <option value="8s">8 seconds</option>
                  <option value="10s">10 seconds</option>
                  <option value="15s">15 seconds</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                  Resolution
                </span>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as VideoResolution)}
                  className="px-3 py-2 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-xs"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={isRunning || !prompt.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-45 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Video...</span>
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" />
                  <span>Generate Video</span>
                </>
              )}
            </button>
          </div>

          {activeJob && isRunning ? (
            <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-400/25 flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
                <span>{activeJob.progressMessage}</span>
              </div>
              <span className="font-mono tabular-nums text-cyan-300">
                {activeJob.elapsedSeconds}s elapsed
              </span>
            </div>
          ) : null}

          {error ? (
            <div className="p-3 rounded-xl border border-rose-400/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          ) : null}
        </form>

        {/* Video History */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Generated Video History</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {videoHistory.length} saved
            </span>
          </div>

          {videoHistory.length === 0 ? (
            <div className="jarvis-glass-panel rounded-2xl p-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No videos generated yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter a prompt above (with optional reference image) to render and download MP4 video.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {videoHistory.map((item) => {
                const src = blobCache[item.mediaFileId];
                return (
                  <div
                    key={item.id}
                    className="jarvis-glass-panel jarvis-surface-hover rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-video bg-[#04070d] flex items-center justify-center">
                      {src ? (
                        <video
                          src={src}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-xs text-slate-400 px-4 text-center">
                          {failedIds[item.mediaFileId]
                            ? 'Video file unavailable in current server session.'
                            : `Loading video · ${item.duration} · ${item.resolution}`}
                        </div>
                      )}
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.style} · {item.aspectRatio} · {item.duration} · {item.resolution}
                        </p>
                        <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2 leading-relaxed">
                          {item.prompt}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={!src}
                          onClick={() =>
                            void downloadMediaFile(
                              item.mediaFileId,
                              `jarvis-${item.mediaFileId}.mp4`,
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 disabled:opacity-40 text-white dark:text-[#04070d] text-xs font-medium cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download MP4
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteHistory(item.id)}
                          title="Delete from history"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
