import { useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  ImagePlus,
  Minus,
  Move,
  Plus,
  RotateCcw,
  ScrollText,
  Tablet,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  DESK_PRESETS,
  HAND_PRESETS,
  UI_COPY,
  type AspectRatio,
  type BookCoverStyle,
  type BookPageAspect,
  type CanvasInteractMode,
  type DisplayMode,
  type Language,
  type PhotoFit,
  type PhotoItem,
  type SwipeStyle,
  type VideoSettings,
} from '../types';

interface StyleControlsPanelProps {
  lang: Language;
  photos: PhotoItem[];
  activeSlideIndex: number;
  settings: VideoSettings;
  handPreviews: Record<string, string>;
  interactMode: CanvasInteractMode;
  onChange: <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]) => void;
  onSelectSlide: (index: number) => void;
  onUpdatePhotoTransform: (
    id: string,
    patch: Partial<Pick<PhotoItem, 'scale' | 'offsetX' | 'offsetY'>>
  ) => void;
  onApplyPhotoTransformToAll: (scale: number, offsetX: number, offsetY: number) => void;
  onUploadCustomDesk: (file: File) => void;
  onRemoveCustomDesk: () => void;
  onActivateCanvasMode: (mode: CanvasInteractMode) => void;
}

const ARM_LEN_MIN = 0.7;
const ARM_LEN_MAX = 1.6;
const ARM_LEN_STEP = 0.05;

const HAND_SCALE_MIN = 0.75;
const HAND_SCALE_MAX = 1.35;
const HAND_SCALE_STEP = 0.05;

const PHOTO_SCALE_MIN = 0.5;
const PHOTO_SCALE_MAX = 2.5;
const PHOTO_SCALE_STEP = 0.05;

const PHOTO_OFFSET_MIN = -100;
const PHOTO_OFFSET_MAX = 100;
const PHOTO_OFFSET_STEP = 5;

const TEXT_SIZE_MIN = 16;
const TEXT_SIZE_MAX = 72;
const TEXT_SIZE_STEP = 2;

const TEXT_POS_MIN = 4;
const TEXT_POS_MAX = 96;
const TEXT_POS_STEP = 2;

const TEXT_COLOR_SWATCHES = [
  '#FFFFFF',
  '#111111',
  '#FBF4E4',
  '#E6B85C',
  '#E11D48',
  '#1E40AF',
];

const BOOK_SCALE_MIN = 0.65;
const BOOK_SCALE_MAX = 1.15;
const BOOK_SCALE_STEP = 0.05;

const BOOK_DIM_MIN = 0.7;
const BOOK_DIM_MAX = 1.3;
const BOOK_DIM_STEP = 0.05;

const BOOK_BORDER_MIN = 0;
const BOOK_BORDER_MAX = 22;
const BOOK_BORDER_STEP = 2;

const BOOK_COVER_SWATCHES = [
  '#2B2522',
  '#4A1822',
  '#1F2937',
  '#21392B',
  '#D8CFC2',
  '#111111',
];

function clampStep(val: number, min: number, max: number): number {
  const rounded = Math.round(val * 100) / 100;
  return Math.max(min, Math.min(max, rounded));
}

export function StyleControlsPanel({
  lang,
  photos,
  activeSlideIndex,
  settings,
  handPreviews,
  interactMode,
  onChange,
  onSelectSlide,
  onUpdatePhotoTransform,
  onApplyPhotoTransformToAll,
  onUploadCustomDesk,
  onRemoveCustomDesk,
  onActivateCanvasMode,
}: StyleControlsPanelProps) {
  const t = UI_COPY[lang];
  const [brokenDesks, setBrokenDesks] = useState<Record<string, boolean>>({});
  const deskFileInputRef = useRef<HTMLInputElement>(null);

  const activePhoto = photos[activeSlideIndex] ?? photos[0] ?? null;

  const displayModes: {
    id: DisplayMode;
    label: string;
    desc: string;
    Icon: typeof Tablet;
  }[] = [
    { id: 'tablet', label: t.modeTablet, desc: t.modeTabletDesc, Icon: Tablet },
    { id: 'book', label: t.modeBook, desc: t.modeBookDesc, Icon: BookOpen },
    { id: 'scroll', label: t.modeScroll, desc: t.modeScrollDesc, Icon: ScrollText },
  ];

  const swipeStyles: { id: SwipeStyle; label: string }[] = [
    { id: 'slide', label: t.swipeSlide },
    { id: 'polaroid', label: t.swipePolaroid },
    { id: 'flip', label: t.swipeFlip },
  ];

  const aspectRatios: { id: AspectRatio; label: string }[] = [
    { id: '9:16', label: '9:16 Reels' },
    { id: '1:1', label: '1:1 Square' },
    { id: '16:9', label: '16:9 Cinema' },
  ];

  const photoFits: { id: PhotoFit; label: string }[] = [
    { id: 'cover', label: t.fitCover },
    { id: 'contain', label: t.fitContain },
  ];

  const bookPageAspects: { id: BookPageAspect; label: string }[] = [
    { id: 'auto', label: t.bookAspectAuto },
    { id: 'portrait', label: t.bookAspectPortrait },
    { id: 'square', label: t.bookAspectSquare },
    { id: 'landscape', label: t.bookAspectLandscape },
  ];

  const bookCoverStyles: {
    id: BookCoverStyle;
    label: string;
    defaultColor: string;
    defaultBorder: number;
  }[] = [
    { id: 'classic', label: t.bookStyleClassic, defaultColor: '#2B2522', defaultBorder: 10 },
    { id: 'linen', label: t.bookStyleLinen, defaultColor: '#D8CFC2', defaultBorder: 10 },
    { id: 'royal', label: t.bookStyleRoyal, defaultColor: '#4A1822', defaultBorder: 12 },
    { id: 'frameless', label: t.bookStyleFrameless, defaultColor: '#1C1917', defaultBorder: 2 },
  ];

  const hasCustomProportions =
    Math.abs(settings.armLength - 1.0) > 0.005 || Math.abs(settings.handScale - 1.0) > 0.005;

  const hasCustomPhotoTransform =
    activePhoto !== null &&
    (Math.abs(activePhoto.scale - 1.0) > 0.005 ||
      activePhoto.offsetX !== 0 ||
      activePhoto.offsetY !== 0);

  const hasCustomTextLayout =
    settings.deskTextSize !== 32 || settings.deskTextX !== 50 || settings.deskTextY !== 6;

  const hasCustomBookDesign =
    settings.bookPageAspect !== 'auto' ||
    Math.abs(settings.bookScale - 1.0) > 0.005 ||
    Math.abs(settings.bookWidthScale - 1.0) > 0.005 ||
    Math.abs(settings.bookHeightScale - 1.0) > 0.005 ||
    settings.bookCoverStyle !== 'classic' ||
    settings.bookCoverColor.toUpperCase() !== '#2B2522' ||
    settings.bookBorderWidth !== 10;

  return (
    <section
      id="style"
      className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-6 scroll-mt-24"
    >
      <h2 className="font-display text-lg font-semibold tracking-tight text-[#111111]">
        {t.styleSectionTitle}
      </h2>

      {/* 1. Custom Viewing Format: Tablet / Book / Scroll */}
      <div className="space-y-2.5">
        <span className="block text-sm font-medium text-[#111111]">
          {t.displayModeLabel}
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {displayModes.map(({ id, label, desc, Icon }) => {
            const active = settings.displayMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange('displayMode', id)}
                aria-pressed={active}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] ${
                  active
                    ? 'border-[#E11D48] ring-1 ring-[#E11D48] bg-[#FFF9FA]'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <div className="flex items-center gap-2.5 mb-1.5">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-[#E11D48] text-white'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <span className="text-sm font-semibold text-[#111111] leading-snug">
                    {label}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 leading-relaxed">{desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1B. Custom Book Size & Cover Design Controls (Visible in Book Mode) */}
      {settings.displayMode === 'book' && (
        <div className="space-y-4 pt-3 border-t border-zinc-100">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-sm font-medium text-[#111111]">
              {t.bookDesignTitle}
            </span>
            {hasCustomBookDesign && (
              <button
                type="button"
                onClick={() => {
                  onChange('bookPageAspect', 'auto');
                  onChange('bookScale', 1.0);
                  onChange('bookWidthScale', 1.0);
                  onChange('bookHeightScale', 1.0);
                  onChange('bookCoverStyle', 'classic');
                  onChange('bookCoverColor', '#2B2522');
                  onChange('bookBorderWidth', 10);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-[#E11D48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.resetBookDesign}</span>
              </button>
            )}
          </div>

          {/* Page Proportion Preset (Auto Exact Image Match vs Custom Ratios) */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-zinc-600">
              {t.bookPageAspectLabel}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-zinc-100 rounded-xl">
              {bookPageAspects.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange('bookPageAspect', opt.id)}
                  className={`px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                    settings.bookPageAspect === opt.id
                      ? 'bg-white text-[#111111] shadow-sm'
                      : 'text-zinc-600 hover:text-[#111111]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Hardcover Design Style Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-zinc-600">
              {t.bookCoverStyleLabel}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {bookCoverStyles.map((style) => {
                const active = settings.bookCoverStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => {
                      onChange('bookCoverStyle', style.id);
                      onChange('bookCoverColor', style.defaultColor);
                      onChange('bookBorderWidth', style.defaultBorder);
                    }}
                    aria-pressed={active}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#E11D48] ring-1 ring-[#E11D48] bg-[#FFF9FA]'
                        : 'border-zinc-200 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-4 h-4 rounded border border-black/15 shrink-0"
                      style={{ backgroundColor: style.defaultColor }}
                    />
                    <span className="text-xs font-semibold text-[#111111] truncate">
                      {style.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hardcover Color Swatches + Custom Color Picker */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-zinc-600">
              {t.bookCoverColorLabel}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {BOOK_COVER_SWATCHES.map((hex) => {
                const isSelected = settings.bookCoverColor.toUpperCase() === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChange('bookCoverColor', hex)}
                    aria-label={`Select book cover color ${hex}`}
                    aria-pressed={isSelected}
                    className={`w-7 h-7 rounded-lg border transition-transform cursor-pointer ${
                      isSelected
                        ? 'ring-2 ring-[#E11D48] ring-offset-2 border-zinc-400 scale-105'
                        : 'border-zinc-300 hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}

              <label className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-lg border border-zinc-200 bg-[#FAFAFA] hover:border-zinc-300 cursor-pointer">
                <input
                  type="color"
                  value={settings.bookCoverColor}
                  onChange={(e) => onChange('bookCoverColor', e.target.value)}
                  aria-label="Custom book cover color"
                  className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                />
                <span className="font-mono tabular-nums text-[11px] text-zinc-600 uppercase">
                  {settings.bookCoverColor}
                </span>
              </label>
            </div>
          </div>

          {/* Book Size, Width, Height, Border Thickness (- / + Steppers) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <NumericStepperControl
              id="book-scale-slider"
              label={t.bookScaleLabel}
              value={settings.bookScale}
              displayValue={`${Math.round(settings.bookScale * 100)}%`}
              min={BOOK_SCALE_MIN}
              max={BOOK_SCALE_MAX}
              step={BOOK_SCALE_STEP}
              onChange={(next) =>
                onChange('bookScale', clampStep(next, BOOK_SCALE_MIN, BOOK_SCALE_MAX))
              }
            />

            <NumericStepperControl
              id="book-border-slider"
              label={t.bookBorderLabel}
              value={settings.bookBorderWidth}
              displayValue={`${settings.bookBorderWidth}px`}
              min={BOOK_BORDER_MIN}
              max={BOOK_BORDER_MAX}
              step={BOOK_BORDER_STEP}
              onChange={(next) =>
                onChange(
                  'bookBorderWidth',
                  Math.round(clampStep(next, BOOK_BORDER_MIN, BOOK_BORDER_MAX))
                )
              }
            />

            <NumericStepperControl
              id="book-width-slider"
              label={t.bookWidthLabel}
              value={settings.bookWidthScale}
              displayValue={`${Math.round(settings.bookWidthScale * 100)}%`}
              min={BOOK_DIM_MIN}
              max={BOOK_DIM_MAX}
              step={BOOK_DIM_STEP}
              onChange={(next) =>
                onChange('bookWidthScale', clampStep(next, BOOK_DIM_MIN, BOOK_DIM_MAX))
              }
            />

            <NumericStepperControl
              id="book-height-slider"
              label={t.bookHeightLabel}
              value={settings.bookHeightScale}
              displayValue={`${Math.round(settings.bookHeightScale * 100)}%`}
              min={BOOK_DIM_MIN}
              max={BOOK_DIM_MAX}
              step={BOOK_DIM_STEP}
              onChange={(next) =>
                onChange('bookHeightScale', clampStep(next, BOOK_DIM_MIN, BOOK_DIM_MAX))
              }
            />
          </div>
        </div>
      )}

      {/* 2. Active Photo Size & Position Editor (Drag + Custom - / +) */}
      {activePhoto && (
        <div className="space-y-4 pt-3 border-t border-zinc-100">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-0.5 min-w-0">
              <span className="block text-sm font-medium text-[#111111]">
                {t.photoAdjustTitle}
              </span>
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <span className="font-mono tabular-nums font-medium text-[#111111]">
                  #{String(activeSlideIndex + 1).padStart(2, '0')} /{' '}
                  {String(photos.length).padStart(2, '0')}
                </span>
                <span className="truncate max-w-[180px]">{activePhoto.name}</span>
                {photos.length > 1 && (
                  <div className="inline-flex items-center gap-0.5 ml-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectSlide((activeSlideIndex - 1 + photos.length) % photos.length)
                      }
                      aria-label="Previous photo"
                      className="w-6 h-6 rounded border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-700 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectSlide((activeSlideIndex + 1) % photos.length)}
                      aria-label="Next photo"
                      className="w-6 h-6 rounded border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-700 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onActivateCanvasMode(interactMode === 'drag-photo' ? 'play' : 'drag-photo')
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  interactMode === 'drag-photo'
                    ? 'bg-[#E11D48] text-white border-[#E11D48]'
                    : 'bg-white text-[#111111] border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <Move className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.dragOnCanvasBtn}</span>
              </button>

              {photos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyPhotoTransformToAll(
                      activePhoto.scale,
                      activePhoto.offsetX,
                      activePhoto.offsetY
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-[#111111] bg-zinc-100 hover:bg-zinc-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CopyCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.applyToAllPhotos}</span>
                </button>
              )}

              {hasCustomPhotoTransform && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePhotoTransform(activePhoto.id, {
                      scale: 1,
                      offsetX: 0,
                      offsetY: 0,
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-[#E11D48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.resetPhotoTransform}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <NumericStepperControl
              id="photo-scale-slider"
              label={t.photoSizeLabel}
              value={activePhoto.scale}
              displayValue={`${Math.round(activePhoto.scale * 100)}%`}
              min={PHOTO_SCALE_MIN}
              max={PHOTO_SCALE_MAX}
              step={PHOTO_SCALE_STEP}
              onChange={(next) =>
                onUpdatePhotoTransform(activePhoto.id, {
                  scale: clampStep(next, PHOTO_SCALE_MIN, PHOTO_SCALE_MAX),
                })
              }
            />

            <NumericStepperControl
              id="photo-pos-x-slider"
              label={t.photoPosXLabel}
              value={activePhoto.offsetX}
              displayValue={`${activePhoto.offsetX > 0 ? '+' : ''}${Math.round(activePhoto.offsetX)}%`}
              min={PHOTO_OFFSET_MIN}
              max={PHOTO_OFFSET_MAX}
              step={PHOTO_OFFSET_STEP}
              onChange={(next) =>
                onUpdatePhotoTransform(activePhoto.id, {
                  offsetX: Math.round(clampStep(next, PHOTO_OFFSET_MIN, PHOTO_OFFSET_MAX)),
                })
              }
            />

            <NumericStepperControl
              id="photo-pos-y-slider"
              label={t.photoPosYLabel}
              value={activePhoto.offsetY}
              displayValue={`${activePhoto.offsetY > 0 ? '+' : ''}${Math.round(activePhoto.offsetY)}%`}
              min={PHOTO_OFFSET_MIN}
              max={PHOTO_OFFSET_MAX}
              step={PHOTO_OFFSET_STEP}
              onChange={(next) =>
                onUpdatePhotoTransform(activePhoto.id, {
                  offsetY: Math.round(clampStep(next, PHOTO_OFFSET_MIN, PHOTO_OFFSET_MAX)),
                })
              }
            />
          </div>
        </div>
      )}

      {/* 3. Full-Arm Hand Type Picker (6 Styles — Transparent Full-Arm Previews) */}
      <div className="space-y-2.5 pt-2 border-t border-zinc-100">
        <span className="block text-sm font-medium text-[#111111]">
          {t.handTypeLabel}
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {HAND_PRESETS.map((hand) => {
            const selected = settings.handType === hand.id;
            const previewUrl = handPreviews[hand.id];

            return (
              <button
                key={hand.id}
                type="button"
                onClick={() => onChange('handType', hand.id)}
                aria-pressed={selected}
                className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] ${
                  selected
                    ? 'border-[#E11D48] ring-1 ring-[#E11D48] bg-[#FFF9FA]'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <div className="aspect-[3/4] max-h-40 w-full bg-[#F2F0EC] flex items-end justify-center overflow-hidden pt-2 px-2">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt={lang === 'my' ? hand.nameMy : hand.nameEn}
                      referrerPolicy="no-referrer"
                      className="h-full w-auto object-contain object-bottom drop-shadow-sm group-hover:scale-105 transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                      {lang === 'my' ? hand.nameMy : hand.nameEn}
                    </div>
                  )}
                </div>
                <div className="p-2.5 space-y-0.5">
                  <p className="text-sm font-semibold text-[#111111] truncate">
                    {lang === 'my' ? hand.nameMy : hand.nameEn}
                  </p>
                  <p className="text-xs text-zinc-500 truncate">
                    {lang === 'my' ? hand.tagMy : hand.tagEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Custom + / - Arm Length & Hand Size Controls */}
      <div className="space-y-4 pt-3 border-t border-zinc-100">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-[#111111]">
            {t.armProportionsTitle}
          </span>
          {hasCustomProportions && (
            <button
              type="button"
              onClick={() => {
                onChange('armLength', 1.0);
                onChange('handScale', 1.0);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-[#E11D48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.resetProportions}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <NumericStepperControl
            id="arm-length-slider"
            label={t.armLengthLabel}
            hint={t.armLengthHint}
            value={settings.armLength}
            displayValue={`${Math.round(settings.armLength * 100)}%`}
            min={ARM_LEN_MIN}
            max={ARM_LEN_MAX}
            step={ARM_LEN_STEP}
            onChange={(next) => onChange('armLength', clampStep(next, ARM_LEN_MIN, ARM_LEN_MAX))}
          />

          <NumericStepperControl
            id="hand-scale-slider"
            label={t.handSizeLabel}
            hint={t.handSizeHint}
            value={settings.handScale}
            displayValue={`${Math.round(settings.handScale * 100)}%`}
            min={HAND_SCALE_MIN}
            max={HAND_SCALE_MAX}
            step={HAND_SCALE_STEP}
            onChange={(next) =>
              onChange('handScale', clampStep(next, HAND_SCALE_MIN, HAND_SCALE_MAX))
            }
          />
        </div>
      </div>

      {/* 5. Tabletop Desk Surface Picker + Custom Image Upload */}
      <div className="space-y-2.5 pt-2 border-t border-zinc-100">
        <span className="block text-sm font-medium text-[#111111]">{t.deskLabel}</span>

        <input
          ref={deskFileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadCustomDesk(file);
            }
            e.target.value = '';
          }}
        />

        <div className="grid grid-cols-2 gap-3">
          {DESK_PRESETS.map((desk) => {
            const selected = settings.deskId === desk.id;
            const isBroken = brokenDesks[desk.id];

            return (
              <button
                key={desk.id}
                type="button"
                onClick={() => onChange('deskId', desk.id)}
                aria-pressed={selected}
                className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] ${
                  selected
                    ? 'border-[#E11D48] ring-1 ring-[#E11D48] bg-[#FFF9FA]'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <div
                  className="aspect-[16/9] w-full overflow-hidden bg-zinc-100"
                  style={isBroken ? { background: desk.fallbackGradient } : undefined}
                >
                  {!isBroken && (
                    <img
                      src={desk.imageUrl}
                      alt={lang === 'my' ? desk.nameMy : desk.nameEn}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenDesks((prev) => ({ ...prev, [desk.id]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}
                </div>
                <div className="p-2.5 space-y-0.5">
                  <p className="text-sm font-semibold text-[#111111] truncate">
                    {lang === 'my' ? desk.nameMy : desk.nameEn}
                  </p>
                  <p className="text-xs text-zinc-500 truncate">
                    {lang === 'my' ? desk.subtitleMy : desk.subtitleEn}
                  </p>
                </div>
              </button>
            );
          })}

          {/* 4th Card: Custom Uploaded Tabletop Background */}
          <div
            className={`rounded-xl overflow-hidden border transition-all flex flex-col ${
              settings.deskId === 'custom' && settings.customDeskUrl
                ? 'border-[#E11D48] ring-1 ring-[#E11D48] bg-[#FFF9FA]'
                : 'border-zinc-200 bg-white hover:border-zinc-300'
            }`}
          >
            {settings.customDeskUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => onChange('deskId', 'custom')}
                  aria-pressed={settings.deskId === 'custom'}
                  className="aspect-[16/9] w-full overflow-hidden bg-zinc-100 cursor-pointer block focus-visible:outline-none"
                >
                  <img
                    src={settings.customDeskUrl}
                    alt={t.customDeskTitle}
                    className="w-full h-full object-cover"
                  />
                </button>
                <div className="p-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onChange('deskId', 'custom')}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="text-sm font-semibold text-[#111111] truncate">
                      {t.customDeskTitle}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => deskFileInputRef.current?.click()}
                      title={t.replaceDeskBtn}
                      aria-label={t.replaceDeskBtn}
                      className="p-1.5 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-600 hover:text-[#111111] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onRemoveCustomDesk}
                      title={t.removeDeskBtn}
                      aria-label={t.removeDeskBtn}
                      className="p-1.5 rounded-md border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-500 hover:text-[#E11D48] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => deskFileInputRef.current?.click()}
                className="flex-1 flex flex-col justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
              >
                <div className="aspect-[16/9] w-full bg-[#F4F4F5] border-b border-dashed border-zinc-300 flex flex-col items-center justify-center gap-1.5 text-zinc-500 hover:text-[#111111] transition-colors">
                  <ImagePlus className="w-5 h-5" aria-hidden="true" />
                  <span className="text-xs font-medium">{t.uploadDeskBtn}</span>
                </div>
                <div className="p-2.5 space-y-0.5">
                  <p className="text-sm font-semibold text-[#111111] truncate">
                    {t.customDeskTitle}
                  </p>
                  <p className="text-xs text-zinc-500 truncate">{t.customDeskSub}</p>
                </div>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 6. Tabletop Background Text Editor (Text, Size -/+, Color, Position X/Y -/+ & Drag) */}
      <div className="space-y-4 pt-3 border-t border-zinc-100">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <label htmlFor="desk-text-input" className="text-sm font-medium text-[#111111]">
            {t.deskTextTitle}
          </label>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onActivateCanvasMode(interactMode === 'drag-text' ? 'play' : 'drag-text')
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                interactMode === 'drag-text'
                  ? 'bg-[#E11D48] text-white border-[#E11D48]'
                  : 'bg-white text-[#111111] border-zinc-200 hover:border-zinc-300'
              }`}
            >
              <Type className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.dragOnCanvasBtn}</span>
            </button>

            {hasCustomTextLayout && (
              <button
                type="button"
                onClick={() => {
                  onChange('deskTextSize', 32);
                  onChange('deskTextX', 50);
                  onChange('deskTextY', 6);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-[#E11D48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.resetDeskText}</span>
              </button>
            )}
          </div>
        </div>

        <textarea
          id="desk-text-input"
          rows={2}
          value={settings.deskText}
          onChange={(e) => onChange('deskText', e.target.value)}
          placeholder={t.deskTextPlaceholder}
          maxLength={120}
          className="w-full px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-zinc-400 bg-[#FAFAFA] border border-zinc-200 rounded-xl focus:outline-none focus:border-zinc-400 focus:bg-white transition-colors resize-none"
        />

        {/* Text Color Picker Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-zinc-600">{t.deskTextColorLabel}</span>
          <div className="flex flex-wrap items-center gap-2">
            {TEXT_COLOR_SWATCHES.map((hex) => {
              const isSelected = settings.deskTextColor.toUpperCase() === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onChange('deskTextColor', hex)}
                  aria-label={`Select text color ${hex}`}
                  aria-pressed={isSelected}
                  className={`w-7 h-7 rounded-lg border transition-transform cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-[#E11D48] ring-offset-2 border-zinc-400 scale-105'
                      : 'border-zinc-300 hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              );
            })}

            <label className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-lg border border-zinc-200 bg-[#FAFAFA] hover:border-zinc-300 cursor-pointer">
              <input
                type="color"
                value={settings.deskTextColor}
                onChange={(e) => onChange('deskTextColor', e.target.value)}
                aria-label="Custom text color"
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
              />
              <span className="font-mono tabular-nums text-[11px] text-zinc-600 uppercase">
                {settings.deskTextColor}
              </span>
            </label>
          </div>
        </div>

        {/* Text Size, Position X, Position Y (- / + Steppers & Sliders) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <NumericStepperControl
            id="desk-text-size-slider"
            label={t.deskTextSizeLabel}
            value={settings.deskTextSize}
            displayValue={`${settings.deskTextSize}px`}
            min={TEXT_SIZE_MIN}
            max={TEXT_SIZE_MAX}
            step={TEXT_SIZE_STEP}
            onChange={(next) =>
              onChange('deskTextSize', Math.round(clampStep(next, TEXT_SIZE_MIN, TEXT_SIZE_MAX)))
            }
          />

          <NumericStepperControl
            id="desk-text-x-slider"
            label={t.deskTextPosXLabel}
            value={settings.deskTextX}
            displayValue={`${settings.deskTextX}%`}
            min={TEXT_POS_MIN}
            max={TEXT_POS_MAX}
            step={TEXT_POS_STEP}
            onChange={(next) =>
              onChange('deskTextX', Math.round(clampStep(next, TEXT_POS_MIN, TEXT_POS_MAX)))
            }
          />

          <NumericStepperControl
            id="desk-text-y-slider"
            label={t.deskTextPosYLabel}
            value={settings.deskTextY}
            displayValue={`${settings.deskTextY}%`}
            min={TEXT_POS_MIN}
            max={TEXT_POS_MAX}
            step={TEXT_POS_STEP}
            onChange={(next) =>
              onChange('deskTextY', Math.round(clampStep(next, TEXT_POS_MIN, TEXT_POS_MAX)))
            }
          />
        </div>
      </div>

      {/* 7. Aspect Ratio, Photo Fit, & Tablet Sub-Style */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-zinc-100">
        <div className="space-y-2">
          <span className="block text-sm font-medium text-[#111111]">
            {t.aspectRatioLabel}
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 rounded-xl">
            {aspectRatios.map((ar) => (
              <button
                key={ar.id}
                type="button"
                onClick={() => onChange('aspectRatio', ar.id)}
                className={`px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                  settings.aspectRatio === ar.id
                    ? 'bg-white text-[#111111] shadow-sm'
                    : 'text-zinc-600 hover:text-[#111111]'
                }`}
              >
                {ar.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-[#111111]">
            {t.photoFitLabel}
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
            {photoFits.map((fit) => (
              <button
                key={fit.id}
                type="button"
                onClick={() => onChange('photoFit', fit.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                  settings.photoFit === fit.id
                    ? 'bg-white text-[#111111] shadow-sm'
                    : 'text-zinc-600 hover:text-[#111111]'
                }`}
              >
                {fit.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {settings.displayMode === 'tablet' && (
        <div className="space-y-2">
          <span className="block text-sm font-medium text-[#111111]">
            {t.swipeStyleLabel}
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 rounded-xl">
            {swipeStyles.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChange('swipeStyle', s.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                  settings.swipeStyle === s.id
                    ? 'bg-white text-[#111111] shadow-sm'
                    : 'text-zinc-600 hover:text-[#111111]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 8. Duration Slider & Title Input */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-zinc-100">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="duration-slider" className="font-medium text-[#111111]">
              {t.durationLabel}
            </label>
            <span className="font-mono tabular-nums text-xs text-zinc-600">
              {settings.secondsPerPhoto.toFixed(1)} {t.secondsUnit}
            </span>
          </div>
          <input
            id="duration-slider"
            type="range"
            min={2.2}
            max={5.0}
            step={0.2}
            value={settings.secondsPerPhoto}
            onChange={(e) => onChange('secondsPerPhoto', parseFloat(e.target.value))}
            className="w-full studio-slider"
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="opening-title" className="block text-sm font-medium text-[#111111]">
            {t.titleOverlayLabel}
          </label>
          <input
            id="opening-title"
            type="text"
            value={settings.titleText}
            onChange={(e) => onChange('titleText', e.target.value)}
            placeholder={t.titlePlaceholder}
            maxLength={42}
            className="w-full px-3 py-2 text-sm text-[#111111] placeholder:text-zinc-400 bg-[#FAFAFA] border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-400 focus:bg-white transition-colors"
          />
        </div>
      </div>

      {/* 9. Clean Toggle Rows */}
      <div className="divide-y divide-zinc-100 border-t border-zinc-100 pt-1">
        <ToggleRow
          label={t.audioLabel}
          description={t.audioDesc}
          checked={settings.enableAudio}
          onChange={(val) => onChange('enableAudio', val)}
        />
        {settings.displayMode === 'book' && (
          <ToggleRow
            label={t.bookAutoBwLabel}
            description={t.bookAutoBwDesc}
            checked={settings.bookAutoBwPage}
            onChange={(val) => onChange('bookAutoBwPage', val)}
          />
        )}
        {settings.displayMode === 'tablet' && (
          <ToggleRow
            label={t.heartsLabel}
            description={t.heartsDesc}
            checked={settings.enableHearts}
            onChange={(val) => onChange('enableHearts', val)}
          />
        )}
      </div>
    </section>
  );
}

interface NumericStepperControlProps {
  id: string;
  label: string;
  hint?: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}

function NumericStepperControl({
  id,
  label,
  hint,
  value,
  displayValue,
  min,
  max,
  step,
  onChange,
}: NumericStepperControlProps) {
  const atMin = value <= min + 0.0001;
  const atMax = value >= max - 0.0001;

  return (
    <div className="p-3 rounded-xl bg-[#FAFAFA] border border-zinc-200/90 space-y-2.5">
      <div className="space-y-0.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={id} className="block text-xs font-semibold text-[#111111] truncate">
            {label}
          </label>
          <span className="font-mono tabular-nums text-xs font-semibold text-[#111111] shrink-0">
            {displayValue}
          </span>
        </div>
        {hint && <p className="text-[11px] text-zinc-500 leading-snug">{hint}</p>}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(value - step)}
          disabled={atMin}
          aria-label={`Decrease ${label}`}
          className="w-10 h-10 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 active:scale-95 disabled:opacity-35 disabled:hover:bg-white flex items-center justify-center text-[#111111] transition-all shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="flex-1 px-1">
          <input
            id={id}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(parseFloat(e.target.value))}
            className="w-full studio-slider"
          />
        </div>

        <button
          type="button"
          onClick={() => onChange(value + step)}
          disabled={atMax}
          aria-label={`Increase ${label}`}
          className="w-10 h-10 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 active:scale-95 disabled:opacity-35 disabled:hover:bg-white flex items-center justify-center text-[#111111] transition-all shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 first:pt-3 last:pb-0">
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-[#111111]">{label}</p>
        <p className="text-xs text-zinc-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#E11D48] ${
          checked ? 'bg-[#E11D48]' : 'bg-zinc-200'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
