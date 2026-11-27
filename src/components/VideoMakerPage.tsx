import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Clapperboard,
  Copy,
  Download,
  Film,
  Loader2,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  UI_COPY,
  type ExportResult,
  type Language,
  type PhotoFit,
  type VideoMakerAspect,
  type VideoMakerClip,
  type VideoTransitionStyle,
} from '../types';
import {
  getClipEffectiveDuration,
  getTotalSequenceDuration,
  inspectVideoClip,
  mergeVideoClips,
  resolveOutputDimensions,
  type VideoMergeProgress,
} from '../engine/videoMerger';

interface VideoMakerPageProps {
  lang: Language;
  clips: VideoMakerClip[];
  studioExportedVideo: ExportResult | null;
  onAddClips: (incoming: VideoMakerClip[]) => void;
  onUpdateClip: (id: string, patch: Partial<VideoMakerClip>) => void;
  onMoveClip: (index: number, direction: -1 | 1) => void;
  onDuplicateClip: (index: number) => void;
  onRemoveClip: (id: string) => void;
  onClearClips: () => void;
  onSendMergedToVoiceover: (merged: ExportResult) => void;
  onBackToStudio: () => void;
  onLanguageSwitch: (next: Language) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function applyPreservesPitch(el: HTMLMediaElement) {
  const m = el as HTMLMediaElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  if ('preservesPitch' in m) m.preservesPitch = true;
  if ('mozPreservesPitch' in m) m.mozPreservesPitch = true;
  if ('webkitPreservesPitch' in m) m.webkitPreservesPitch = true;
}

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5];

export function VideoMakerPage({
  lang,
  clips,
  studioExportedVideo,
  onAddClips,
  onUpdateClip,
  onMoveClip,
  onDuplicateClip,
  onRemoveClip,
  onClearClips,
  onSendMergedToVoiceover,
  onBackToStudio,
  onLanguageSwitch,
}: VideoMakerPageProps) {
  const t = UI_COPY[lang];

  // Merge output settings
  const [aspect, setAspect] = useState<VideoMakerAspect>('auto');
  const [fit, setFit] = useState<PhotoFit>('cover');
  const [transition, setTransition] = useState<VideoTransitionStyle>('crossfade');

  // Upload & drag state
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Live sequential preview state
  const [activeClipIndex, setActiveClipIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [clipLocalTimeSec, setClipLocalTimeSec] = useState(0);

  // Final merge export state
  const [isMerging, setIsMerging] = useState(false);
  const [mergeProgress, setMergeProgress] = useState<VideoMergeProgress>({
    ratio: 0,
    activeClipIndex: 0,
    totalClips: 0,
  });
  const [mergedResult, setMergedResult] = useState<ExportResult | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const mergeAbortRef = useRef<AbortController | null>(null);
  const autoAdvanceRef = useRef(false);

  const totalDurationSec = useMemo(() => getTotalSequenceDuration(clips), [clips]);
  const outputDims = useMemo(() => resolveOutputDimensions(clips, aspect), [clips, aspect]);

  // Precompute start offset of each clip on the combined timeline
  const clipTimelineOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = 0;
    for (const c of clips) {
      offsets.push(acc);
      acc += getClipEffectiveDuration(c);
    }
    return offsets;
  }, [clips]);

  const safeActiveIndex = clips.length === 0 ? 0 : Math.min(activeClipIndex, clips.length - 1);
  const activeClip = clips[safeActiveIndex] ?? null;

  const globalPlayheadSec = useMemo(() => {
    if (!activeClip) return 0;
    const base = clipTimelineOffsets[safeActiveIndex] ?? 0;
    const elapsedInClip =
      Math.max(0, clipLocalTimeSec - activeClip.trimStartSec) / Math.max(0.5, activeClip.speed);
    return clamp(base + elapsedInClip, 0, totalDurationSec);
  }, [activeClip, clipTimelineOffsets, safeActiveIndex, clipLocalTimeSec, totalDurationSec]);

  // Keep activeClipIndex clamped when clips are deleted
  useEffect(() => {
    if (clips.length === 0) {
      setActiveClipIndex(0);
      setIsPlaying(false);
      setClipLocalTimeSec(0);
    } else if (activeClipIndex >= clips.length) {
      setActiveClipIndex(clips.length - 1);
    }
  }, [clips.length, activeClipIndex]);

  // Cleanup merged video blob URL on replacement or unmount
  useEffect(() => {
    return () => {
      if (mergedResult?.url.startsWith('blob:')) {
        URL.revokeObjectURL(mergedResult.url);
      }
    };
  }, [mergedResult]);

  useEffect(() => {
    return () => {
      mergeAbortRef.current?.abort();
    };
  }, []);

  // Configure preview <video> whenever active clip changes
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!video || !activeClip) return;

    applyPreservesPitch(video);
    video.playbackRate = clamp(activeClip.speed, 0.5, 2.0);
    video.muted = activeClip.muted;
    video.volume = clamp(activeClip.volume, 0, 1);

    const handleLoaded = () => {
      video.currentTime = activeClip.trimStartSec;
      setClipLocalTimeSec(activeClip.trimStartSec);
      applyPreservesPitch(video);
      video.playbackRate = clamp(activeClip.speed, 0.5, 2.0);
      if (autoAdvanceRef.current) {
        autoAdvanceRef.current = false;
        void video.play().catch(() => setIsPlaying(false));
      }
    };

    if (video.readyState >= 1) {
      handleLoaded();
    } else {
      video.addEventListener('loadedmetadata', handleLoaded, { once: true });
      return () => video.removeEventListener('loadedmetadata', handleLoaded);
    }
  }, [activeClip?.id]);

  // Update speed/mute live on the preview video element
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!video || !activeClip) return;
    applyPreservesPitch(video);
    video.playbackRate = clamp(activeClip.speed, 0.5, 2.0);
    video.muted = activeClip.muted;
    video.volume = clamp(activeClip.volume, 0, 1);
  }, [activeClip?.speed, activeClip?.muted, activeClip?.volume]);

  // Monitor trimEndSec during live playback to advance seamlessly to next clip
  useEffect(() => {
    if (!isPlaying || !activeClip) return;

    let rafId = 0;
    const monitor = () => {
      const video = previewVideoRef.current;
      if (!video) return;

      setClipLocalTimeSec(video.currentTime);

      if (video.ended || video.currentTime >= activeClip.trimEndSec - 0.04) {
        if (safeActiveIndex < clips.length - 1) {
          autoAdvanceRef.current = true;
          setActiveClipIndex(safeActiveIndex + 1);
          return;
        }
        video.pause();
        setIsPlaying(false);
        return;
      }

      rafId = requestAnimationFrame(monitor);
    };

    rafId = requestAnimationFrame(monitor);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activeClip, safeActiveIndex, clips.length]);

  const handleTogglePlay = useCallback(() => {
    const video = previewVideoRef.current;
    if (!video || !activeClip) return;

    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
      return;
    }

    // If at very end of final clip, restart from clip 0
    if (
      safeActiveIndex === clips.length - 1 &&
      (video.ended || video.currentTime >= activeClip.trimEndSec - 0.08)
    ) {
      if (clips.length > 1) {
        autoAdvanceRef.current = true;
        setActiveClipIndex(0);
        setIsPlaying(true);
        return;
      }
      video.currentTime = activeClip.trimStartSec;
      setClipLocalTimeSec(activeClip.trimStartSec);
    } else if (video.currentTime < activeClip.trimStartSec) {
      video.currentTime = activeClip.trimStartSec;
    }

    applyPreservesPitch(video);
    video.playbackRate = clamp(activeClip.speed, 0.5, 2.0);
    video.muted = activeClip.muted;
    void video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
  }, [isPlaying, activeClip, safeActiveIndex, clips.length]);

  const handleRestartSequence = useCallback(() => {
    if (clips.length === 0) return;
    if (safeActiveIndex !== 0) {
      autoAdvanceRef.current = true;
      setActiveClipIndex(0);
      setIsPlaying(true);
      return;
    }
    const video = previewVideoRef.current;
    const first = clips[0];
    if (video && first) {
      video.currentTime = first.trimStartSec;
      setClipLocalTimeSec(first.trimStartSec);
      void video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  }, [clips, safeActiveIndex]);

  const handleSeekGlobal = useCallback(
    (targetGlobalSec: number) => {
      if (clips.length === 0) return;
      const safeTarget = clamp(targetGlobalSec, 0, totalDurationSec);

      let targetIdx = clips.length - 1;
      for (let i = 0; i < clips.length; i++) {
        const start = clipTimelineOffsets[i];
        const dur = getClipEffectiveDuration(clips[i]);
        if (safeTarget <= start + dur || i === clips.length - 1) {
          targetIdx = i;
          break;
        }
      }

      const clip = clips[targetIdx];
      const offsetInClip = Math.max(0, safeTarget - clipTimelineOffsets[targetIdx]);
      const localSec = clamp(
        clip.trimStartSec + offsetInClip * clip.speed,
        clip.trimStartSec,
        clip.trimEndSec
      );

      if (targetIdx === safeActiveIndex) {
        if (previewVideoRef.current) {
          previewVideoRef.current.currentTime = localSec;
        }
        setClipLocalTimeSec(localSec);
      } else {
        autoAdvanceRef.current = isPlaying;
        setActiveClipIndex(targetIdx);
        setClipLocalTimeSec(localSec);
      }
    },
    [clips, totalDurationSec, clipTimelineOffsets, safeActiveIndex, isPlaying]
  );

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(f.name)
    );
    if (files.length === 0) return;

    setIsInspecting(true);
    setUploadError(null);
    setMergedResult(null);

    try {
      const inspected: VideoMakerClip[] = [];
      for (const file of files) {
        const clip = await inspectVideoClip(file, file.name);
        inspected.push(clip);
      }
      if (inspected.length > 0) {
        onAddClips(inspected);
      }
    } catch {
      setUploadError(
        lang === 'my'
          ? 'ဗီဒီယိုဖိုင်အချို့ကို ဖတ်ရှု၍မရပါ။ MP4 သို့မဟုတ် WebM ဖိုင်ဖြင့် စမ်းသပ်ပါ။'
          : 'Could not read one of the selected video files. Please try MP4 or WebM clips.'
      );
    } finally {
      setIsInspecting(false);
    }
  };

  const handleImportStudioVideo = async () => {
    if (!studioExportedVideo) return;
    setIsInspecting(true);
    setUploadError(null);
    setMergedResult(null);
    try {
      const clip = await inspectVideoClip(
        studioExportedVideo.blob,
        `Studio Video.${studioExportedVideo.extension}`,
        studioExportedVideo.durationSec
      );
      onAddClips([clip]);
    } finally {
      setIsInspecting(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  const handleStartMerge = async () => {
    if (clips.length === 0 || isMerging) return;

    // Pause live preview before recording combined video
    previewVideoRef.current?.pause();
    setIsPlaying(false);

    const controller = new AbortController();
    mergeAbortRef.current = controller;

    setIsMerging(true);
    setMergeProgress({ ratio: 0, activeClipIndex: 0, totalClips: clips.length });
    setMergeError(null);
    setMergedResult(null);

    try {
      const result = await mergeVideoClips(
        clips,
        { aspect, fit, transition },
        (progress) => setMergeProgress(progress),
        controller.signal
      );
      setMergedResult(result);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setMergeError(
          err instanceof Error
            ? err.message
            : lang === 'my'
              ? 'ဗီဒီယိုပေါင်းဆက်ရာတွင် အခက်အခဲရှိပါသည်။ ထပ်မံကြိုးစားပါ။'
              : 'Could not merge videos in this browser. Please try again.'
        );
      }
    } finally {
      setIsMerging(false);
      mergeAbortRef.current = null;
    }
  };

  const handleCancelMerge = () => {
    mergeAbortRef.current?.abort();
  };

  const stageMaxWidthClass =
    outputDims.width < outputDims.height
      ? 'max-w-[300px]'
      : outputDims.width === outputDims.height
        ? 'max-w-[400px]'
        : 'max-w-full';

  return (
    <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-7">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Page Header Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-zinc-200">
        <div className="space-y-2 max-w-2xl">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-[#111111] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.voBackToStudio}</span>
          </button>

          <h1
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]"
            style={{ textWrap: 'balance' }}
          >
            {t.vmPageTitle}
          </h1>
          <p className="text-sm sm:text-[15px] text-zinc-600 leading-relaxed">
            {t.vmPageSubtitle}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-zinc-500 font-mono tabular-nums">
            <span>
              {clips.length} {t.vmClipsUnit}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {totalDurationSec.toFixed(1)} {t.secondsUnit}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {outputDims.width}×{outputDims.height}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-start md:self-end">
          <div
            role="group"
            aria-label="Language switch"
            className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onLanguageSwitch('my')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                lang === 'my'
                  ? 'bg-white text-[#111111] shadow-sm'
                  : 'text-zinc-600 hover:text-[#111111]'
              }`}
            >
              မြန်မာ
            </button>
            <button
              type="button"
              onClick={() => onLanguageSwitch('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                lang === 'en'
                  ? 'bg-white text-[#111111] shadow-sm'
                  : 'text-zinc-600 hover:text-[#111111]'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </div>

      {/* 2-Column Video Maker Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 Columns: Upload Queue, Reorder, Trim & Output Settings */}
        <div className="lg:col-span-7 space-y-6 order-2 lg:order-1">
          {/* Section 01: Upload & Arrange Short Videos */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold tracking-tight text-[#111111]">
                {t.vmUploadSectionTitle}
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                {studioExportedVideo && (
                  <button
                    type="button"
                    onClick={() => void handleImportStudioVideo()}
                    disabled={isInspecting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111111] bg-zinc-100 hover:bg-zinc-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-[#E11D48]" aria-hidden="true" />
                    <span>{t.vmImportStudioBtn}</span>
                  </button>
                )}

                {clips.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isInspecting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#111111] hover:bg-zinc-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.vmAddMoreVideosBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setMergedResult(null);
                        onClearClips();
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-zinc-500 hover:text-[#E11D48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t.clearAll}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Drag-and-Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-xl border border-dashed p-6 text-center transition-colors cursor-pointer ${
                isDraggingOver
                  ? 'border-[#E11D48] bg-rose-50/60'
                  : 'border-zinc-300 bg-[#FAFAFA] hover:border-zinc-400'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-white border border-zinc-200 text-[#E11D48] flex items-center justify-center mx-auto mb-3 shadow-xs">
                {isInspecting ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
              <p className="text-sm font-semibold text-[#111111]">
                {isInspecting ? t.vmLoadingClips : t.vmDropTitle}
              </p>
              <p className="text-xs text-zinc-500 mt-1">{t.vmDropHint}</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#E11D48] rounded-lg">
                  <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.vmChooseVideosBtn}</span>
                </span>
              </div>
            </div>

            {uploadError && (
              <p
                className="text-xs text-[#E11D48] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
                role="alert"
              >
                {uploadError}
              </p>
            )}

            {/* Proportional Visual Combined Sequence Bar */}
            {clips.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono tabular-nums">
                  <span>
                    {clips.length} {t.vmClipsUnit}
                  </span>
                  <span>
                    {lang === 'my' ? 'စုစုပေါင်းကြာချိန်' : 'Total'}: {totalDurationSec.toFixed(1)}s
                  </span>
                </div>
                <div className="flex w-full h-7 rounded-lg overflow-hidden bg-zinc-100 gap-0.5 p-0.5">
                  {clips.map((clip, idx) => {
                    const eff = getClipEffectiveDuration(clip);
                    const pct = Math.max(4, (eff / Math.max(0.1, totalDurationSec)) * 100);
                    const isSelected = idx === safeActiveIndex;
                    return (
                      <button
                        key={clip.id}
                        type="button"
                        onClick={() => {
                          autoAdvanceRef.current = isPlaying;
                          setActiveClipIndex(idx);
                          setClipLocalTimeSec(clip.trimStartSec);
                        }}
                        style={{ width: `${pct}%` }}
                        title={`#${idx + 1} ${clip.name} (${eff.toFixed(1)}s)`}
                        className={`h-full rounded-md px-1.5 text-[10px] font-mono font-semibold truncate transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#E11D48] text-white'
                            : idx % 2 === 0
                              ? 'bg-[#111111] text-white/90 hover:bg-zinc-800'
                              : 'bg-zinc-600 text-white/90 hover:bg-zinc-700'
                        }`}
                      >
                        #{idx + 1} · {eff.toFixed(1)}s
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Reorderable Clip Cards */}
            {clips.length > 0 && (
              <div className="space-y-3">
                {clips.map((clip, index) => {
                  const isSelected = index === safeActiveIndex;
                  const effectiveDur = getClipEffectiveDuration(clip);

                  return (
                    <div
                      key={clip.id}
                      className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                        isSelected
                          ? 'border-[#E11D48] bg-[#E11D48]/[0.03]'
                          : 'border-zinc-200 bg-white hover:border-zinc-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Thumbnail & Order Badge */}
                        <button
                          type="button"
                          onClick={() => {
                            autoAdvanceRef.current = false;
                            setIsPlaying(false);
                            setActiveClipIndex(index);
                            setClipLocalTimeSec(clip.trimStartSec);
                          }}
                          className="relative w-16 h-16 rounded-lg overflow-hidden bg-zinc-900 shrink-0 cursor-pointer group"
                        >
                          {clip.thumbnailUrl ? (
                            <img
                              src={clip.thumbnailUrl}
                              alt={clip.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-500">
                              <Film className="w-5 h-5" />
                            </div>
                          )}
                          <span className="absolute top-1 left-1 bg-[#111111]/85 text-white font-mono text-[10px] font-bold px-1.5 py-0.5 rounded">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                        </button>

                        {/* Clip Info */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#111111] truncate">
                              {clip.name}
                            </p>
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#E11D48] shrink-0">
                              {effectiveDur.toFixed(1)}s
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500 font-mono tabular-nums">
                            <span>
                              {clip.width}×{clip.height}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatFileSize(clip.sizeBytes)}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {clip.trimStartSec.toFixed(1)}s–{clip.trimEndSec.toFixed(1)}s
                            </span>
                          </div>
                        </div>

                        {/* Reorder / Duplicate / Mute / Remove */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setMergedResult(null);
                              onMoveClip(index, -1);
                            }}
                            disabled={index === 0}
                            aria-label="Move clip up"
                            className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMergedResult(null);
                              onMoveClip(index, 1);
                            }}
                            disabled={index === clips.length - 1}
                            aria-label="Move clip down"
                            className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMergedResult(null);
                              onDuplicateClip(index);
                            }}
                            title="Duplicate clip"
                            aria-label="Duplicate clip"
                            className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMergedResult(null);
                              onRemoveClip(clip.id);
                            }}
                            aria-label="Remove clip"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-[#E11D48] hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Per-Clip Trim, Speed & Audio Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-zinc-100 text-xs">
                        {/* Trim Start */}
                        <div className="flex items-center justify-between gap-1.5 bg-[#FAFAFA] border border-zinc-200/80 rounded-lg px-2 py-1">
                          <span className="text-[11px] text-zinc-500">{t.vmTrimStart}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setMergedResult(null);
                                onUpdateClip(clip.id, {
                                  trimStartSec: clamp(
                                    Math.round((clip.trimStartSec - 0.5) * 10) / 10,
                                    0,
                                    Math.max(0, clip.trimEndSec - 0.3)
                                  ),
                                });
                              }}
                              aria-label="Decrease start trim"
                              className="w-6 h-6 rounded border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-mono tabular-nums text-[11px] w-9 text-center">
                              {clip.trimStartSec.toFixed(1)}s
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setMergedResult(null);
                                onUpdateClip(clip.id, {
                                  trimStartSec: clamp(
                                    Math.round((clip.trimStartSec + 0.5) * 10) / 10,
                                    0,
                                    Math.max(0, clip.trimEndSec - 0.3)
                                  ),
                                });
                              }}
                              aria-label="Increase start trim"
                              className="w-6 h-6 rounded border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Trim End */}
                        <div className="flex items-center justify-between gap-1.5 bg-[#FAFAFA] border border-zinc-200/80 rounded-lg px-2 py-1">
                          <span className="text-[11px] text-zinc-500">{t.vmTrimEnd}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setMergedResult(null);
                                onUpdateClip(clip.id, {
                                  trimEndSec: clamp(
                                    Math.round((clip.trimEndSec - 0.5) * 10) / 10,
                                    Math.min(clip.durationSec, clip.trimStartSec + 0.3),
                                    clip.durationSec
                                  ),
                                });
                              }}
                              aria-label="Decrease end trim"
                              className="w-6 h-6 rounded border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-mono tabular-nums text-[11px] w-9 text-center">
                              {clip.trimEndSec.toFixed(1)}s
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setMergedResult(null);
                                onUpdateClip(clip.id, {
                                  trimEndSec: clamp(
                                    Math.round((clip.trimEndSec + 0.5) * 10) / 10,
                                    Math.min(clip.durationSec, clip.trimStartSec + 0.3),
                                    clip.durationSec
                                  ),
                                });
                              }}
                              aria-label="Increase end trim"
                              className="w-6 h-6 rounded border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Speed & Mute */}
                        <div className="flex items-center justify-between gap-1.5 bg-[#FAFAFA] border border-zinc-200/80 rounded-lg px-2 py-1">
                          <div className="flex items-center gap-1">
                            {SPEED_OPTIONS.map((sp) => (
                              <button
                                key={sp}
                                type="button"
                                onClick={() => {
                                  setMergedResult(null);
                                  onUpdateClip(clip.id, { speed: sp });
                                }}
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-medium transition-colors cursor-pointer ${
                                  Math.abs(clip.speed - sp) < 0.01
                                    ? 'bg-[#111111] text-white'
                                    : 'text-zinc-600 hover:bg-zinc-200'
                                }`}
                              >
                                {sp}x
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setMergedResult(null);
                              onUpdateClip(clip.id, { muted: !clip.muted });
                            }}
                            title={clip.muted ? t.vmMuted : t.vmAudioOn}
                            aria-label={clip.muted ? t.vmMuted : t.vmAudioOn}
                            className={`p-1 rounded transition-colors cursor-pointer ${
                              clip.muted
                                ? 'text-zinc-400 hover:text-[#111111]'
                                : 'text-[#E11D48] bg-rose-50'
                            }`}
                          >
                            {clip.muted ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 02: Combined Video Output Settings */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold tracking-tight text-[#111111]">
              {t.vmSettingsTitle}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Output Aspect Ratio */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-600">
                  {t.vmAspectLabel}
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'auto', label: t.vmAspectAuto },
                      { id: '9:16', label: '9:16 · Reels' },
                      { id: '1:1', label: '1:1 · Square' },
                      { id: '16:9', label: '16:9 · YouTube' },
                    ] as { id: VideoMakerAspect; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setAspect(opt.id);
                        setMergedResult(null);
                      }}
                      className={`px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap truncate cursor-pointer ${
                        aspect === opt.id
                          ? 'border-[#111111] bg-[#111111] text-white'
                          : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Video Framing */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-600">
                  {t.vmFitLabel}
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFit('cover');
                      setMergedResult(null);
                    }}
                    className={`px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                      fit === 'cover'
                        ? 'border-[#111111] bg-[#111111] text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                    }`}
                  >
                    {t.vmFitCover}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFit('contain');
                      setMergedResult(null);
                    }}
                    className={`px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                      fit === 'contain'
                        ? 'border-[#111111] bg-[#111111] text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                    }`}
                  >
                    {t.vmFitContain}
                  </button>
                </div>
              </div>
            </div>

            {/* Transition Between Clips */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-zinc-600">
                {t.vmTransitionLabel}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'cut', label: t.vmTransCut },
                    { id: 'crossfade', label: t.vmTransCrossfade },
                    { id: 'fade-black', label: t.vmTransFadeBlack },
                  ] as { id: VideoTransitionStyle; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTransition(opt.id);
                      setMergedResult(null);
                    }}
                    className={`px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap truncate cursor-pointer ${
                      transition === opt.id
                        ? 'border-[#E11D48] bg-[#E11D48] text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Right 5 Columns: Sticky Combined Sequence Preview & Final Merge Export */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5 order-1 lg:order-2">
          {/* Combined Sequence Live Preview */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold tracking-tight text-[#111111]">
                {t.vmPreviewTitle}
              </h2>
              {clips.length > 0 && (
                <span className="font-mono tabular-nums text-xs text-zinc-500">
                  #{safeActiveIndex + 1} / {clips.length}
                </span>
              )}
            </div>

            {!activeClip ? (
              <div className="rounded-xl bg-[#F4F4F5] p-10 text-center space-y-2">
                <Film className="w-8 h-8 text-zinc-400 mx-auto" aria-hidden="true" />
                <p className="text-xs text-zinc-500">{t.vmNeedVideos}</p>
              </div>
            ) : (
              <>
                <div className="bg-[#F4F4F5] rounded-xl p-4 flex justify-center">
                  <div
                    className={`relative w-full ${stageMaxWidthClass} rounded-xl overflow-hidden shadow-lg bg-zinc-950`}
                    style={{ aspectRatio: `${outputDims.width} / ${outputDims.height}` }}
                  >
                    <video
                      ref={previewVideoRef}
                      key={activeClip.id}
                      src={activeClip.url}
                      playsInline
                      onClick={handleTogglePlay}
                      className={`w-full h-full cursor-pointer ${
                        fit === 'cover' ? 'object-cover' : 'object-contain'
                      }`}
                    />
                  </div>
                </div>

                {/* Unified Sequence Scrubber */}
                <div className="space-y-2.5">
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Combined sequence timeline"
                    aria-valuemin={0}
                    aria-valuemax={Number(totalDurationSec.toFixed(1))}
                    aria-valuenow={Number(globalPlayheadSec.toFixed(1))}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                      handleSeekGlobal(ratio * totalDurationSec);
                    }}
                    className="relative h-3 rounded-full bg-zinc-100 cursor-pointer overflow-hidden"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-[#E11D48] rounded-full"
                      style={{
                        width: `${clamp((globalPlayheadSec / Math.max(0.1, totalDurationSec)) * 100, 0, 100)}%`,
                      }}
                    />
                    {clips.length > 1 &&
                      clipTimelineOffsets.slice(1).map((offsetSec, idx) => (
                        <span
                          key={clips[idx + 1]?.id ?? idx}
                          aria-hidden="true"
                          className="absolute top-0 bottom-0 w-px bg-white/85"
                          style={{ left: `${(offsetSec / Math.max(0.1, totalDurationSec)) * 100}%` }}
                        />
                      ))}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#111111] hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.pause}</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.play}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleRestartSequence}
                        title={t.restart}
                        aria-label={t.restart}
                        className="p-2 text-zinc-600 hover:text-[#111111] hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="font-mono tabular-nums text-xs text-zinc-500">
                      <span className="text-[#111111] font-medium">
                        {formatTime(globalPlayheadSec)}
                      </span>{' '}
                      / {formatTime(totalDurationSec)}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Merge & Export Long Video Card */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold tracking-tight text-[#111111]">
                {t.vmMergeCta}
              </h3>
              <span className="font-mono tabular-nums text-xs text-zinc-500">
                {totalDurationSec.toFixed(1)}s
              </span>
            </div>

            {isMerging ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111111]">
                    {t.vmMergingLabel} ({mergeProgress.activeClipIndex + 1}/{mergeProgress.totalClips})
                  </span>
                  <span className="font-mono tabular-nums text-zinc-600">
                    {Math.round(mergeProgress.ratio * 100)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                  <div
                    className="h-full bg-[#E11D48] transition-[width] duration-100"
                    style={{ width: `${Math.round(mergeProgress.ratio * 100)}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancelMerge}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.cancelExport}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartMerge()}
                disabled={clips.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-zinc-200 disabled:text-zinc-500 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Clapperboard className="w-4 h-4" aria-hidden="true" />
                <span>{t.vmMergeCta}</span>
              </button>
            )}

            {mergeError && (
              <p className="text-xs text-[#E11D48] leading-relaxed" role="alert">
                {mergeError}
              </p>
            )}

            {mergedResult && !isMerging && (
              <div className="pt-3 border-t border-zinc-100 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#111111]">{t.vmMergedReady}</span>
                  <span className="font-mono tabular-nums text-zinc-500">
                    .{mergedResult.extension} · {formatFileSize(mergedResult.sizeBytes)}
                  </span>
                </div>

                <video
                  src={mergedResult.url}
                  controls
                  playsInline
                  className="w-full max-h-60 rounded-xl bg-zinc-950"
                />

                <div className="space-y-2">
                  <a
                    href={mergedResult.url}
                    download={`momoreel-long-video.${mergedResult.extension}`}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#111111] hover:bg-zinc-800 rounded-xl transition-colors"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>{t.vmDownloadMerged}</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onSendMergedToVoiceover(mergedResult)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-xl transition-colors cursor-pointer"
                  >
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>{t.vmSendToVoiceover}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
