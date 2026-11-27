import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowRight,
  Download,
  Mic,
  Minus,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Type,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CANVAS_DIMENSIONS,
  UI_COPY,
  type CanvasInteractMode,
  type ExportResult,
  type Language,
  type PhotoItem,
  type VideoSettings,
} from '../types';
import {
  getTotalDuration,
  renderVideoFrame,
  type LoadedMedia,
} from '../engine/videoRenderer';

interface PreviewStageProps {
  lang: Language;
  photos: PhotoItem[];
  activeSlideIndex: number;
  settings: VideoSettings;
  media: LoadedMedia;
  mediaVersion: number;
  isPlaying: boolean;
  currentTimeSec: number;
  liveSoundEnabled: boolean;
  interactMode: CanvasInteractMode;
  isExporting: boolean;
  exportProgress: number;
  exportResult: ExportResult | null;
  exportError: string | null;
  onTogglePlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSeek: (timeSec: number) => void;
  onToggleLiveSound: () => void;
  onChangeInteractMode: (mode: CanvasInteractMode) => void;
  onUpdatePhotoTransform: (
    id: string,
    patch: Partial<Pick<PhotoItem, 'scale' | 'offsetX' | 'offsetY'>>
  ) => void;
  onChangeSetting: <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]) => void;
  onStartExport: () => void;
  onCancelExport: () => void;
  onOpenVoiceover: () => void;
}

interface DragState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  originPhotoX: number;
  originPhotoY: number;
  originTextX: number;
  originTextY: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PreviewStage({
  lang,
  photos,
  activeSlideIndex,
  settings,
  media,
  mediaVersion,
  isPlaying,
  currentTimeSec,
  liveSoundEnabled,
  interactMode,
  isExporting,
  exportProgress,
  exportResult,
  exportError,
  onTogglePlay,
  onPause,
  onRestart,
  onSeek,
  onToggleLiveSound,
  onChangeInteractMode,
  onUpdatePhotoTransform,
  onChangeSetting,
  onStartExport,
  onCancelExport,
  onOpenVoiceover,
}: PreviewStageProps) {
  const t = UI_COPY[lang];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dims = CANVAS_DIMENSIONS[settings.aspectRatio];
  const totalDuration = getTotalDuration(photos.length, settings.secondsPerPhoto);
  const activePhoto = photos[activeSlideIndex] ?? photos[0] ?? null;

  // Redraw canvas whenever time, settings, photos, edit guide mode, or loaded media update
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderVideoFrame(
      ctx,
      dims.width,
      dims.height,
      currentTimeSec,
      photos,
      settings,
      media,
      true,
      interactMode === 'play' ? null : interactMode
    );
  }, [
    currentTimeSec,
    dims.width,
    dims.height,
    photos,
    settings,
    media,
    mediaVersion,
    interactMode,
  ]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (interactMode === 'play') {
      onTogglePlay();
      return;
    }

    if (interactMode === 'drag-photo' && !activePhoto) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    if (interactMode === 'drag-photo' && isPlaying) {
      onPause();
    }

    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originPhotoX: activePhoto?.offsetX ?? 0,
      originPhotoY: activePhoto?.offsetY ?? 0,
      originTextX: settings.deskTextX,
      originTextY: settings.deskTextY,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (interactMode === 'drag-photo' && activePhoto) {
      // Scale drag sensitivity gently so photo tracks fingertip naturally inside Tablet/Book/Scroll
      const sensitivity = settings.displayMode === 'book' ? 210 : 155;
      let nextX = clamp(Math.round(drag.originPhotoX + (dx / rect.width) * sensitivity), -100, 100);
      let nextY = clamp(Math.round(drag.originPhotoY + (dy / rect.height) * sensitivity), -100, 100);
      if (Math.abs(nextX) <= 2) nextX = 0;
      if (Math.abs(nextY) <= 2) nextY = 0;
      onUpdatePhotoTransform(activePhoto.id, { offsetX: nextX, offsetY: nextY });
    } else if (interactMode === 'drag-text') {
      let nextX = clamp(Math.round(drag.originTextX + (dx / rect.width) * 100), 4, 96);
      const nextY = clamp(Math.round(drag.originTextY + (dy / rect.height) * 100), 4, 96);
      if (Math.abs(nextX - 50) <= 1.5) nextX = 50;
      onChangeSetting('deskTextX', nextX);
      onChangeSetting('deskTextY', nextY);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      dragRef.current = null;
      setIsDragging(false);
    }
  };

  const progressRatio = totalDuration > 0 ? Math.min(1, currentTimeSec / totalDuration) : 0;

  const stageMaxWidthClass =
    settings.aspectRatio === '9:16'
      ? 'max-w-[330px]'
      : settings.aspectRatio === '1:1'
        ? 'max-w-[440px]'
        : 'max-w-full';

  const canvasCursorClass =
    interactMode === 'play'
      ? 'cursor-pointer'
      : isDragging
        ? 'cursor-grabbing touch-none'
        : 'cursor-grab touch-none';

  return (
    <aside className="lg:sticky lg:top-24 space-y-5">
      {/* Live Canvas Stage */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold tracking-tight text-[#111111]">
            {t.previewTitle}
          </h2>
          <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono tabular-nums">
            <span>{settings.aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span>
              {dims.width}×{dims.height}
            </span>
          </div>
        </div>

        {/* Direct Canvas Interaction Mode Switcher: Play | Drag Photo | Drag Text */}
        <div
          role="group"
          aria-label="Preview interaction mode"
          className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 rounded-xl"
        >
          <button
            type="button"
            onClick={() => onChangeInteractMode('play')}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
              interactMode === 'play'
                ? 'bg-white text-[#111111] shadow-sm'
                : 'text-zinc-600 hover:text-[#111111]'
            }`}
          >
            <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t.modePlayCanvas}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeInteractMode('drag-photo');
              if (isPlaying) onPause();
            }}
            disabled={!activePhoto}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer disabled:opacity-40 ${
              interactMode === 'drag-photo'
                ? 'bg-[#E11D48] text-white shadow-sm'
                : 'text-zinc-600 hover:text-[#111111]'
            }`}
          >
            <Move className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t.modeDragPhoto}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeInteractMode('drag-text')}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
              interactMode === 'drag-text'
                ? 'bg-[#E11D48] text-white shadow-sm'
                : 'text-zinc-600 hover:text-[#111111]'
            }`}
          >
            <Type className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t.modeDragText}</span>
          </button>
        </div>

        {/* Focal Visual Anchor: Crisp Animated & Direct-Draggable Canvas */}
        <div className="flex flex-col items-center gap-2.5 bg-[#F4F4F5] rounded-xl p-4 sm:p-5">
          <div
            className={`relative w-full ${stageMaxWidthClass} rounded-xl overflow-hidden shadow-lg bg-zinc-900 select-none`}
            style={{ aspectRatio: `${dims.width} / ${dims.height}` }}
          >
            <canvas
              ref={canvasRef}
              width={dims.width}
              height={dims.height}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`w-full h-full block ${canvasCursorClass}`}
              aria-label="Animated short video preview"
            />
          </div>

          {/* Contextual Quick Direct-Edit Strip when Dragging Photo or Text */}
          {interactMode === 'drag-photo' && activePhoto && (
            <div className="w-full space-y-2 pt-1">
              <p className="text-[11px] text-center text-zinc-600">{t.dragPhotoHint}</p>
              <div className="flex items-center justify-between gap-2 bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5">
                <span className="font-mono tabular-nums text-[11px] text-zinc-600 truncate">
                  #{String(activeSlideIndex + 1).padStart(2, '0')} ·{' '}
                  {Math.round(activePhoto.scale * 100)}% ({activePhoto.offsetX >= 0 ? '+' : ''}
                  {activePhoto.offsetX}%, {activePhoto.offsetY >= 0 ? '+' : ''}
                  {activePhoto.offsetY}%)
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePhotoTransform(activePhoto.id, {
                        scale: clamp(Math.round((activePhoto.scale - 0.05) * 100) / 100, 0.5, 2.5),
                      })
                    }
                    aria-label="Zoom out photo"
                    className="w-8 h-8 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-[#111111] cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePhotoTransform(activePhoto.id, {
                        scale: clamp(Math.round((activePhoto.scale + 0.05) * 100) / 100, 0.5, 2.5),
                      })
                    }
                    aria-label="Zoom in photo"
                    className="w-8 h-8 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-[#111111] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePhotoTransform(activePhoto.id, {
                        scale: 1,
                        offsetX: 0,
                        offsetY: 0,
                      })
                    }
                    title={t.resetPhotoTransform}
                    aria-label={t.resetPhotoTransform}
                    className="w-8 h-8 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-600 hover:text-[#E11D48] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {interactMode === 'drag-text' && (
            <div className="w-full space-y-2 pt-1">
              <p className="text-[11px] text-center text-zinc-600">{t.dragTextHint}</p>
              <div className="flex items-center justify-between gap-2 bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5">
                <span className="font-mono tabular-nums text-[11px] text-zinc-600 truncate">
                  {settings.deskTextSize}px · X {settings.deskTextX}% · Y {settings.deskTextY}%
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSetting('deskTextSize', clamp(settings.deskTextSize - 2, 16, 72))
                    }
                    aria-label="Decrease text size"
                    className="w-8 h-8 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-[#111111] cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSetting('deskTextSize', clamp(settings.deskTextSize + 2, 16, 72))
                    }
                    aria-label="Increase text size"
                    className="w-8 h-8 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-[#111111] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeSetting('deskTextX', 50);
                      onChangeSetting('deskTextY', 6);
                      onChangeSetting('deskTextSize', 32);
                    }}
                    title={t.resetDeskText}
                    aria-label={t.resetDeskText}
                    className="w-8 h-8 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-600 hover:text-[#E11D48] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Interactive Timeline Scrubber */}
        <div className="space-y-2.5">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Timeline scrubber"
            aria-valuemin={0}
            aria-valuemax={Number(totalDuration.toFixed(1))}
            aria-valuenow={Number(currentTimeSec.toFixed(1))}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              onSeek(ratio * totalDuration);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') onSeek(Math.min(totalDuration, currentTimeSec + 0.5));
              if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTimeSec - 0.5));
            }}
            className="relative h-3 rounded-full bg-zinc-100 cursor-pointer overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
          >
            <div
              className="absolute inset-y-0 left-0 bg-[#E11D48] rounded-full transition-[width] duration-75"
              style={{ width: `${progressRatio * 100}%` }}
            />
            {photos.length > 1 &&
              photos.slice(1).map((p, i) => {
                const pos = (((i + 1) * settings.secondsPerPhoto) / totalDuration) * 100;
                return (
                  <span
                    key={p.id}
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 w-px bg-white/80"
                    style={{ left: `${pos}%` }}
                  />
                );
              })}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTogglePlay}
                disabled={photos.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#111111] hover:bg-zinc-800 disabled:bg-zinc-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                onClick={onRestart}
                disabled={photos.length === 0}
                title={t.restart}
                aria-label={t.restart}
                className="p-2 text-zinc-600 hover:text-[#111111] hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onToggleLiveSound}
                title={liveSoundEnabled ? t.soundOn : t.soundOff}
                aria-label={liveSoundEnabled ? t.soundOn : t.soundOff}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  liveSoundEnabled
                    ? 'text-[#E11D48] bg-[#E11D48]/10'
                    : 'text-zinc-500 hover:text-[#111111] hover:bg-zinc-100'
                }`}
              >
                {liveSoundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="font-mono tabular-nums text-xs text-zinc-500 whitespace-nowrap">
              <span className="text-[#111111] font-medium">
                {formatTimecode(currentTimeSec)}
              </span>{' '}
              / {formatTimecode(totalDuration)}
            </div>
          </div>
        </div>
      </div>

      {/* Export Studio Card */}
      <div
        id="export"
        className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 scroll-mt-24"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold tracking-tight text-[#111111]">
            {t.exportPanelTitle}
          </h3>
          <span className="font-mono tabular-nums text-xs text-zinc-500">
            30 fps · {totalDuration.toFixed(1)}s
          </span>
        </div>

        {isExporting ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#111111]">{t.exportingLabel}</span>
              <span className="font-mono tabular-nums text-zinc-600">
                {Math.round(exportProgress * 100)}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
              <div
                className="h-full bg-[#E11D48] transition-[width] duration-100"
                style={{ width: `${Math.round(exportProgress * 100)}%` }}
              />
            </div>
            <button
              type="button"
              onClick={onCancelExport}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.cancelExport}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onStartExport}
            disabled={photos.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-zinc-200 disabled:text-zinc-500 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#E11D48]"
          >
            <Video className="w-4 h-4" aria-hidden="true" />
            <span>{t.exportButton}</span>
          </button>
        )}

        {exportError && (
          <p className="text-xs text-[#E11D48] leading-relaxed" role="alert">
            {exportError}
          </p>
        )}

        {exportResult && !isExporting && (
          <div className="pt-3 border-t border-zinc-100 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#111111]">{t.exportReady}</span>
              <span className="font-mono tabular-nums text-zinc-500">
                .{exportResult.extension} · {formatFileSize(exportResult.sizeBytes)}
              </span>
            </div>

            <video
              src={exportResult.url}
              controls
              playsInline
              className="w-full max-h-60 rounded-xl bg-zinc-950"
            />

            <div className="space-y-2">
              <a
                href={exportResult.url}
                download={`momoreel-moments.${exportResult.extension}`}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#111111] hover:bg-zinc-800 rounded-xl transition-colors"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.downloadVideo}</span>
              </a>

              <button
                type="button"
                onClick={onOpenVoiceover}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-xl transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>{t.addVoiceoverCta}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
