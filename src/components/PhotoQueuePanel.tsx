import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Contrast,
  FileText,
  Heart,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { UI_COPY, type Language, type PhotoItem } from '../types';

export interface PdfImportProgress {
  current: number;
  total: number;
  fileName: string;
}

export interface PdfImportNotice {
  type: 'error' | 'info';
  text: string;
}

interface PhotoQueuePanelProps {
  lang: Language;
  photos: PhotoItem[];
  activeSlideIndex: number;
  pdfImportProgress: PdfImportProgress | null;
  pdfImportNotice: PdfImportNotice | null;
  onAddFiles: (files: FileList) => void;
  onSelectSlide: (index: number) => void;
  onMovePhoto: (index: number, direction: -1 | 1) => void;
  onRemovePhoto: (id: string) => void;
  onUpdateCaption: (id: string, caption: string) => void;
  onToggleLike: (id: string) => void;
  onToggleBlackAndWhite: (id: string) => void;
  onClearAll: () => void;
}

export function PhotoQueuePanel({
  lang,
  photos,
  activeSlideIndex,
  pdfImportProgress,
  pdfImportNotice,
  onAddFiles,
  onSelectSlide,
  onMovePhoto,
  onRemovePhoto,
  onUpdateCaption,
  onToggleLike,
  onToggleBlackAndWhite,
  onClearAll,
}: PhotoQueuePanelProps) {
  const t = UI_COPY[lang];
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  const usingSamples = photos.length > 0 && photos.every((p) => p.isSample);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <section
      id="photos"
      className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-5 scroll-mt-24"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold tracking-tight text-[#111111]">
            {t.photosSectionTitle}
          </h2>
          {usingSamples && (
            <p className="text-xs text-zinc-500 leading-relaxed">{t.sampleNotice}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={Boolean(pdfImportProgress)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111111] bg-zinc-100 hover:bg-zinc-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
          >
            <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.addMorePhotos}</span>
          </button>

          <button
            type="button"
            onClick={() => pdfInputRef.current?.click()}
            disabled={Boolean(pdfImportProgress)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E11D48] bg-[#FFF1F2] hover:bg-[#FFE4E6] border border-[#FECDD3] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.uploadPdfBtn}</span>
          </button>

          {photos.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-2.5 py-2 text-xs font-medium text-zinc-500 hover:text-[#E11D48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.clearAll}
            </button>
          )}
        </div>
      </div>

      {/* Hidden multi-image + PDF file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        multiple
        onChange={handleFileChange}
        className="hidden"
        aria-label={t.browseFiles}
      />

      {/* Dedicated PDF file picker */}
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={handleFileChange}
        className="hidden"
        aria-label={t.uploadPdfBtn}
      />

      {/* Drag & drop upload zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-xl border border-dashed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] ${
          isDragging
            ? 'border-[#E11D48] bg-[#E11D48]/5'
            : 'border-zinc-300 bg-[#FAFAFA] hover:border-zinc-400 hover:bg-zinc-50'
        }`}
      >
        <div className="flex items-center gap-4 text-left">
          <div className="w-11 h-11 rounded-xl bg-white border border-zinc-200 flex items-center justify-center shrink-0 text-zinc-700">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-[#111111]">{t.uploadTitle}</p>
            <p className="text-xs text-zinc-500">{t.uploadHint}</p>
          </div>
        </div>
        <span className="px-4 py-2 text-xs font-medium text-white bg-[#111111] rounded-lg whitespace-nowrap shrink-0">
          {t.browseFiles}
        </span>
      </div>

      {/* PDF Extraction Progress Bar */}
      {pdfImportProgress && (
        <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-zinc-200 space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-3.5 h-3.5 text-[#E11D48] animate-spin shrink-0" aria-hidden="true" />
              <span className="font-medium text-[#111111] truncate">
                {t.pdfImportingLabel} ({pdfImportProgress.fileName})
              </span>
            </div>
            <span className="font-mono tabular-nums text-zinc-600 shrink-0">
              {pdfImportProgress.current} / {pdfImportProgress.total}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-zinc-200 overflow-hidden">
            <div
              className="h-full bg-[#E11D48] transition-[width] duration-150"
              style={{
                width: `${Math.round((pdfImportProgress.current / Math.max(1, pdfImportProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* PDF Info / Error Notice */}
      {pdfImportNotice && !pdfImportProgress && (
        <p
          role={pdfImportNotice.type === 'error' ? 'alert' : 'status'}
          className={`text-xs leading-relaxed ${
            pdfImportNotice.type === 'error' ? 'text-[#E11D48]' : 'text-zinc-600'
          }`}
        >
          {pdfImportNotice.text}
        </p>
      )}

      {/* Photo Queue List */}
      {photos.length === 0 ? (
        <div className="py-10 text-center text-sm text-zinc-500 border-t border-zinc-100">
          {t.needPhotos}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          {photos.map((photo, idx) => {
            const isActive = idx === activeSlideIndex;
            const isBroken = brokenIds[photo.id];

            return (
              <div
                key={photo.id}
                className={`group flex gap-3.5 p-3 rounded-xl border transition-colors ${
                  isActive
                    ? 'border-[#E11D48]/60 bg-[#FFF9FA]'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                {/* Thumbnail with zero-broken-image fallback */}
                <button
                  type="button"
                  onClick={() => onSelectSlide(idx)}
                  className="relative w-20 h-20 rounded-lg overflow-hidden bg-zinc-100 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
                  aria-label={`Jump to photo ${idx + 1}`}
                >
                  {isBroken ? (
                    <div className="w-full h-full flex items-center justify-center bg-zinc-200 text-zinc-500 text-xs font-mono">
                      {String(idx + 1).padStart(2, '0')}
                    </div>
                  ) : (
                    <img
                      src={photo.url}
                      alt={photo.caption || photo.name}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenIds((prev) => ({ ...prev, [photo.id]: true }))
                      }
                      className={`w-full h-full object-cover transition-[filter] ${
                        photo.isBlackAndWhite ? 'grayscale contrast-110' : ''
                      }`}
                    />
                  )}
                </button>

                {/* Metadata + caption + actions */}
                <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 min-w-0">
                      <span className="font-mono tabular-nums font-medium text-[#111111]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{photo.name}</span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleBlackAndWhite(photo.id)}
                        title={t.bwToggleTitle}
                        aria-label={t.bwToggleTitle}
                        aria-pressed={Boolean(photo.isBlackAndWhite)}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                          photo.isBlackAndWhite
                            ? 'text-white bg-[#111111]'
                            : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <Contrast className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleLike(photo.id)}
                        title={t.heartToggleTitle}
                        aria-label={t.heartToggleTitle}
                        aria-pressed={photo.liked}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                          photo.liked
                            ? 'text-[#E11D48] bg-[#E11D48]/10'
                            : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <Heart
                          className="w-3.5 h-3.5"
                          fill={photo.liked ? 'currentColor' : 'none'}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => onMovePhoto(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move earlier"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-[#111111] hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onMovePhoto(idx, 1)}
                        disabled={idx === photos.length - 1}
                        aria-label="Move later"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-[#111111] hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemovePhoto(photo.id)}
                        aria-label="Remove photo"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-[#E11D48] hover:bg-zinc-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={photo.caption}
                    onChange={(e) => onUpdateCaption(photo.id, e.target.value)}
                    placeholder={t.captionPlaceholder}
                    maxLength={60}
                    className="w-full px-2.5 py-1.5 text-xs text-[#111111] placeholder:text-zinc-400 bg-[#FAFAFA] border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-400 focus:bg-white transition-colors"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
