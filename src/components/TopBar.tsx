import { Clapperboard, Download, Headphones, Mic } from 'lucide-react';
import { UI_COPY, type AppPage, type Language } from '../types';

interface TopBarProps {
  lang: Language;
  activePage: AppPage;
  isExporting: boolean;
  canExport: boolean;
  hasExportedVideo: boolean;
  savedAudioCount: number;
  makerClipCount: number;
  onSelectPage: (page: AppPage) => void;
  onExportClick: () => void;
}

export function TopBar({
  lang,
  activePage,
  isExporting,
  canExport,
  hasExportedVideo,
  savedAudioCount,
  makerClipCount,
  onSelectPage,
  onExportClick,
}: TopBarProps) {
  const t = UI_COPY[lang];

  return (
    <header className="sticky top-0 z-30 bg-[#FAFAFA]/95 backdrop-blur-md border-b border-zinc-200/80">
      <div className="max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectPage('studio')}
          className="font-display text-base sm:text-xl font-bold tracking-tight text-[#111111] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] rounded"
        >
          MomoReel
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-medium text-zinc-600 overflow-x-auto no-scrollbar py-1"
        >
          <button
            type="button"
            onClick={() => onSelectPage('studio')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'studio'
                ? 'text-[#111111] font-semibold underline underline-offset-8 decoration-2 decoration-[#E11D48]'
                : 'hover:text-[#111111]'
            }`}
          >
            {t.navStudio}
          </button>

          <button
            type="button"
            onClick={() => onSelectPage('video-maker')}
            className={`inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'video-maker'
                ? 'text-[#111111] font-semibold underline underline-offset-8 decoration-2 decoration-[#E11D48]'
                : 'hover:text-[#111111]'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5 text-[#E11D48] shrink-0" aria-hidden="true" />
            <span>
              {t.navVideoMaker}
              {makerClipCount > 0 ? ` (${makerClipCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectPage('voiceover')}
            className={`inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'voiceover'
                ? 'text-[#111111] font-semibold underline underline-offset-8 decoration-2 decoration-[#E11D48]'
                : 'hover:text-[#111111]'
            }`}
          >
            <Mic className="w-3.5 h-3.5 text-[#E11D48] shrink-0" aria-hidden="true" />
            <span>{t.navVoiceover}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectPage('audio-room')}
            className={`inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'audio-room'
                ? 'text-[#111111] font-semibold underline underline-offset-8 decoration-2 decoration-[#E11D48]'
                : 'hover:text-[#111111]'
            }`}
          >
            <Headphones className="w-3.5 h-3.5 text-[#E11D48] shrink-0" aria-hidden="true" />
            <span>
              {t.navAudioRoom}
              {savedAudioCount > 0 ? ` (${savedAudioCount})` : ''}
            </span>
          </button>
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="hidden md:flex items-center shrink-0">
          {activePage === 'studio' ? (
            <button
              type="button"
              onClick={onExportClick}
              disabled={!canExport || isExporting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-zinc-300 disabled:text-zinc-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#E11D48]"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.exportCta}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectPage('studio')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111111] bg-white border border-zinc-200 hover:border-zinc-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{hasExportedVideo ? t.voBackToStudio : t.navStudio}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
