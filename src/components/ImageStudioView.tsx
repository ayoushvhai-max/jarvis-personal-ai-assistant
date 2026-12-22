import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Download, Eye, Image as ImageIcon, Loader2, Trash2, X } from 'lucide-react';
import { downloadMediaFile, fetchMediaBlobUrl, generateImage } from '../lib/apiClient';
import { AcousticCore } from './AcousticCore';
import type {
  ImageAspectRatio,
  ImageQuality,
  ImageStyle,
  MediaHistoryItem,
} from '../types/jarvis';

interface ImageStudioViewProps {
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

const STYLE_OPTIONS: Array<{ value: ImageStyle; label: string }> = [
  { value: 'realistic', label: 'Realistic' },
  { value: 'anime', label: 'Anime' },
  { value: '3d', label: '3D Render' },
  { value: 'wallpaper', label: 'Wallpaper' },
  { value: 'cinematic', label: 'Cinematic' },
  { value: 'digital_art', label: 'Digital Art' },
  { value: 'minimal', label: 'Minimal' },
];

const RATIO_OPTIONS: Array<{ value: ImageAspectRatio; label: string }> = [
  { value: '1:1', label: '1:1 Square' },
  { value: '16:9', label: '16:9 Widescreen' },
  { value: '9:16', label: '9:16 Portrait / Mobile' },
  { value: '4:3', label: '4:3 Standard' },
  { value: '3:4', label: '3:4 Vertical' },
];

export function ImageStudioView({
  history,
  onSaveHistory,
  onDeleteHistory,
}: ImageStudioViewProps) {
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<ImageStyle>('realistic');
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>('1:1');
  const [quality, setQuality] = useState<ImageQuality>('standard');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const [blobCache, setBlobCache] = useState<Record<string, string>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const attemptedIdsRef = useRef<Set<string>>(new Set());
  const [previewItem, setPreviewItem] = useState<{
    src: string;
    prompt: string;
    mediaFileId: string;
    mimeType: string;
  } | null>(null);

  const imageHistory = useMemo(() => history.filter((h) => h.type === 'image'), [history]);

  useEffect(() => {
    let active = true;
    const missing = imageHistory.filter(
      (item) => !attemptedIdsRef.current.has(item.mediaFileId),
    );
    if (missing.length === 0) return;

    const batch = missing.slice(0, 12);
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
  }, [imageHistory]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || generating) return;

    setGenerating(true);
    setError('');
    try {
      const res = await generateImage({
        prompt: prompt.trim(),
        style,
        aspectRatio,
        quality,
      });

      const dataUrl = `data:${res.mimeType};base64,${res.imageBase64}`;
      attemptedIdsRef.current.add(res.mediaFileId);
      setBlobCache((prev) => ({ ...prev, [res.mediaFileId]: dataUrl }));
      setPreviewItem({
        src: dataUrl,
        prompt: prompt.trim(),
        mediaFileId: res.mediaFileId,
        mimeType: res.mimeType,
      });

      await onSaveHistory({
        type: 'image',
        prompt: prompt.trim(),
        style: res.style,
        aspectRatio: res.aspectRatio,
        resolution: res.resolution,
        duration: '',
        modelUsed: res.modelUsed,
        mimeType: res.mimeType,
        mediaFileId: res.mediaFileId,
        sizeBytes: res.sizeBytes,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = async (mediaFileId: string, mimeType: string, fallbackSrc?: string) => {
    const ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    const filename = `jarvis-${mediaFileId}.${ext}`;
    try {
      await downloadMediaFile(mediaFileId, filename);
    } catch {
      if (fallbackSrc) {
        const a = document.createElement('a');
        a.href = fallbackSrc;
        a.download = filename;
        a.click();
      }
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 animate-jarvis-enter">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="border-b border-slate-200/75 dark:border-slate-800/70 pb-5 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">AI Image Studio</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Generate realistic visuals, anime art, 3D renders, and high-resolution wallpapers with download and history persistence.
            </p>
          </div>
          {generating ? (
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
            placeholder="Describe the image you want JARVIS to create (e.g. A serene futuristic observatory overlooking Dhaka skyline at twilight)..."
            className="w-full px-4 py-3 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-sm focus:outline-none focus:border-cyan-400/60 resize-none"
          />

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
              Visual Style
            </span>
            <div className="flex flex-wrap gap-1.5">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStyle(opt.value)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    style === opt.value
                      ? 'border-cyan-400/60 bg-cyan-500/14 text-cyan-700 dark:text-cyan-200'
                      : 'border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-[#04070d]/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                  Aspect Ratio
                </span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as ImageAspectRatio)}
                  className="px-3 py-2 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-xs"
                >
                  {RATIO_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                  Resolution Tier
                </span>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as ImageQuality)}
                  className="px-3 py-2 rounded-xl bg-slate-100/90 dark:bg-[#04070d]/85 border border-slate-200/80 dark:border-slate-800 text-xs"
                >
                  <option value="standard">Standard (1K Fast)</option>
                  <option value="hd">High Definition (2K)</option>
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={generating || !prompt.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 dark:bg-cyan-500/95 hover:bg-cyan-500 dark:hover:bg-cyan-400 disabled:opacity-45 text-white dark:text-[#04070d] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Image...</span>
                </>
              ) : (
                <>
                  <ImageIcon className="w-4 h-4" />
                  <span>Generate Image</span>
                </>
              )}
            </button>
          </div>

          {error ? (
            <div className="p-3 rounded-xl border border-rose-400/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          ) : null}
        </form>

        {/* Image History Gallery */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Generated Image History</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {imageHistory.length} saved
            </span>
          </div>

          {imageHistory.length === 0 ? (
            <div className="jarvis-glass-panel rounded-2xl p-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No images generated yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter a prompt and pick a style above to generate and download images.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {imageHistory.map((item) => {
                const src = blobCache[item.mediaFileId];
                return (
                  <div
                    key={item.id}
                    className="jarvis-glass-panel jarvis-surface-hover rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-video bg-slate-100 dark:bg-[#04070d] relative flex items-center justify-center overflow-hidden">
                      {src ? (
                        <img
                          src={src}
                          alt={item.prompt}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-xs text-slate-500 dark:text-slate-400 px-4 text-center">
                          {failedIds[item.mediaFileId]
                            ? 'Image file unavailable in current server session.'
                            : `Loading image · ${item.style} (${item.aspectRatio})`}
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                          {item.style.replace('_', ' ')} · {item.aspectRatio} · {item.resolution}
                        </p>
                        <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2 leading-relaxed">
                          {item.prompt}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!src}
                            onClick={() =>
                              src &&
                              setPreviewItem({
                                src,
                                prompt: item.prompt,
                                mediaFileId: item.mediaFileId,
                                mimeType: item.mimeType,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700/70 text-xs hover:border-cyan-400/50 disabled:opacity-40 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                          <button
                            type="button"
                            disabled={!src}
                            onClick={() =>
                              void handleDownload(item.mediaFileId, item.mimeType, src)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-600 dark:bg-cyan-500/90 hover:bg-cyan-500 disabled:opacity-40 text-white dark:text-[#04070d] text-xs font-semibold cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteHistory(item.id)}
                          title="Delete from history"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer"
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

      {/* Image Preview Modal */}
      {previewItem ? (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="max-w-4xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                {previewItem.prompt}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void handleDownload(
                      previewItem.mediaFileId,
                      previewItem.mimeType,
                      previewItem.src,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-hidden p-4">
              <img
                src={previewItem.src}
                alt={previewItem.prompt}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
