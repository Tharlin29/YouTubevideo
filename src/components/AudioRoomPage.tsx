import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Download,
  Headphones,
  Mic,
  Pause,
  Pencil,
  Play,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { UI_COPY, type Language, type SavedAudioClip } from '../types';
import { probeMediaDuration } from '../engine/voiceoverMuxer';
import type { SaveAudioClipInput } from '../engine/audioRoomDb';

interface AudioRoomPageProps {
  lang: Language;
  clips: SavedAudioClip[];
  activeVoiceClipId: string | null;
  onUseClipInVoiceover: (clip: SavedAudioClip) => void;
  onUploadClipToRoom: (input: SaveAudioClipInput) => Promise<void>;
  onRenameClip: (id: string, title: string) => Promise<void>;
  onDeleteClip: (id: string) => Promise<void>;
  onGoToVoiceover: () => void;
  onLanguageSwitch: (next: Language) => void;
}

type AudioRoomFilter = 'all' | 'my' | 'en' | 'female' | 'male';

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

function formatSavedDate(ts: number, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'my' ? 'my-MM' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function AudioRoomPage({
  lang,
  clips,
  activeVoiceClipId,
  onUseClipInVoiceover,
  onUploadClipToRoom,
  onRenameClip,
  onDeleteClip,
  onGoToVoiceover,
  onLanguageSwitch,
}: AudioRoomPageProps) {
  const t = UI_COPY[lang];
  const [filter, setFilter] = useState<AudioRoomFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Single shared audio element for clean one-at-a-time playback across the library
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const [playCurrentSec, setPlayCurrentSec] = useState(0);

  // Inline rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const totalDurationSec = useMemo(
    () => clips.reduce((acc, c) => acc + (c.durationSec || 0), 0),
    [clips]
  );

  const filteredClips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clips.filter((clip) => {
      if (filter === 'my' && clip.voiceLanguage !== 'my') return false;
      if (filter === 'en' && clip.voiceLanguage !== 'en') return false;
      if (filter === 'female' && clip.voiceGender !== 'female') return false;
      if (filter === 'male' && clip.voiceGender !== 'male') return false;
      if (q) {
        const hay = `${clip.title} ${clip.scriptText} ${clip.voiceLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clips, filter, searchQuery]);

  useEffect(() => {
    const audio = new Audio();
    playerRef.current = audio;

    const handleTime = () => {
      setPlayCurrentSec(audio.currentTime || 0);
    };
    const handleEnded = () => {
      setPlayingClipId(null);
      setPlayCurrentSec(0);
    };

    audio.addEventListener('timeupdate', handleTime);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.pause();
      audio.src = '';
      audio.removeEventListener('timeupdate', handleTime);
      audio.removeEventListener('ended', handleEnded);
    };
  }, []);

  const handleTogglePlay = (clip: SavedAudioClip) => {
    const audio = playerRef.current;
    if (!audio) return;

    if (playingClipId === clip.id) {
      audio.pause();
      setPlayingClipId(null);
      return;
    }

    audio.pause();
    audio.src = clip.url;
    audio.currentTime = 0;
    setPlayCurrentSec(0);
    setPlayingClipId(clip.id);
    void audio.play().catch(() => {
      setPlayingClipId(null);
    });
  };

  const handleSeekClip = (clip: SavedAudioClip, ratio: number) => {
    const audio = playerRef.current;
    if (!audio) return;
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const targetSec = clampedRatio * Math.max(0.1, clip.durationSec);

    if (playingClipId !== clip.id) {
      audio.src = clip.url;
      setPlayingClipId(clip.id);
      void audio.play().catch(() => setPlayingClipId(null));
    }
    audio.currentTime = targetSec;
    setPlayCurrentSec(targetSec);
  };

  const handleDelete = async (id: string) => {
    if (playingClipId === id && playerRef.current) {
      playerRef.current.pause();
      playerRef.current.src = '';
      setPlayingClipId(null);
      setPlayCurrentSec(0);
    }
    await onDeleteClip(id);
  };

  const handleSaveRename = async (id: string) => {
    if (editingTitle.trim()) {
      await onRenameClip(id, editingTitle.trim());
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const handleUploadAudioFile = async (file: File) => {
    setIsUploading(true);
    try {
      const tempUrl = URL.createObjectURL(file);
      const probed = await probeMediaDuration(tempUrl, 'audio');
      URL.revokeObjectURL(tempUrl);

      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp3';
      const baseTitle = file.name.replace(/\.[^.]+$/, '') || 'Uploaded Audio';

      await onUploadClipToRoom({
        title: baseTitle,
        scriptText: '',
        voiceId: 'custom-upload',
        voiceLabel: lang === 'my' ? 'တင်ထားသော အသံဖိုင်' : 'Uploaded Audio',
        voiceLanguage: lang === 'en' ? 'en' : 'my',
        voiceGender: 'custom',
        tone: 'recap',
        durationSec: probed.durationSec || 5,
        mimeType: file.type || 'audio/mpeg',
        extension: ext,
        sizeBytes: file.size,
        blob: file,
      });
    } finally {
      setIsUploading(false);
    }
  };

  const filterTabs: { id: AudioRoomFilter; label: string }[] = [
    { id: 'all', label: t.arFilterAll },
    { id: 'my', label: t.arFilterMy },
    { id: 'en', label: t.arFilterEn },
    { id: 'female', label: t.arFilterFemale },
    { id: 'male', label: t.arFilterMale },
  ];

  return (
    <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-7">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadAudioFile(f);
          e.target.value = '';
        }}
      />

      {/* Page Header Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-zinc-200">
        <div className="space-y-2 max-w-2xl">
          <button
            type="button"
            onClick={onGoToVoiceover}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-[#111111] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.arGoToVoiceover}</span>
          </button>

          <h1
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]"
            style={{ textWrap: 'balance' }}
          >
            {t.arPageTitle}
          </h1>
          <p className="text-sm sm:text-[15px] text-zinc-600 leading-relaxed">
            {t.arPageSubtitle}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-zinc-500 font-mono tabular-nums">
            <span>
              {clips.length} {t.arClipsUnit}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {totalDurationSec.toFixed(1)} {t.secondsUnit}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0 self-start md:self-end">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111111] hover:bg-zinc-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.arUploadAudioBtn}</span>
          </button>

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

      {/* Search & Filter Toolbar */}
      {clips.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.arSearchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-zinc-200 rounded-xl text-[#111111] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#E11D48]/30 focus:border-[#E11D48]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#111111] text-white border-[#111111]'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-300 hover:text-[#111111]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty Library State */}
      {clips.length === 0 ? (
        <section className="bg-white border border-dashed border-zinc-300 rounded-2xl p-10 sm:p-14 text-center space-y-5 max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#E11D48] flex items-center justify-center mx-auto">
            <Headphones className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-lg font-semibold text-[#111111]">
              {t.arEmptyTitle}
            </h2>
            <p className="text-sm text-zinc-600 leading-relaxed max-w-lg mx-auto">
              {t.arEmptyDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onGoToVoiceover}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              <span>{t.arGoToVoiceover}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#111111] bg-white border border-zinc-200 hover:border-zinc-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{t.arUploadAudioBtn}</span>
            </button>
          </div>
        </section>
      ) : filteredClips.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center text-sm text-zinc-500">
          {lang === 'my'
            ? 'ရှာဖွေထားသော အချက်အလက်နှင့် ကိုက်ညီသော အသံဖိုင် မတွေ့ပါ။'
            : 'No saved audio clips match your filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredClips.map((clip) => {
            const isPlayingThis = playingClipId === clip.id;
            const isActiveInVoiceover = activeVoiceClipId === clip.id;
            const progressPct =
              isPlayingThis && clip.durationSec > 0
                ? Math.min(100, (playCurrentSec / clip.durationSec) * 100)
                : 0;
            const isEditing = editingId === clip.id;

            return (
              <article
                key={clip.id}
                className={`bg-white border rounded-2xl p-5 space-y-4 transition-colors ${
                  isActiveInVoiceover
                    ? 'border-[#E11D48] ring-1 ring-[#E11D48]/30'
                    : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                {/* Top Row: Play + Title + Actions */}
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => handleTogglePlay(clip)}
                    aria-label={isPlayingThis ? t.pause : t.play}
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      isPlayingThis
                        ? 'bg-[#E11D48] text-white'
                        : 'bg-[#111111] hover:bg-zinc-800 text-white'
                    }`}
                  >
                    {isPlayingThis ? (
                      <Pause className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveRename(clip.id);
                            if (e.key === 'Escape') {
                              setEditingId(null);
                              setEditingTitle('');
                            }
                          }}
                          autoFocus
                          className="flex-1 min-w-0 px-2.5 py-1 text-sm font-medium border border-[#E11D48] rounded-lg focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveRename(clip.id)}
                          aria-label={t.arSaveRename}
                          className="p-1.5 rounded-lg bg-[#111111] text-white hover:bg-zinc-800 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditingTitle('');
                          }}
                          aria-label={t.cancelExport}
                          className="p-1.5 rounded-lg bg-zinc-100 text-zinc-600 hover:bg-zinc-200 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-[15px] font-semibold text-[#111111] truncate">
                          {clip.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(clip.id);
                            setEditingTitle(clip.title);
                          }}
                          title={t.arRenameTitle}
                          aria-label={t.arRenameTitle}
                          className="p-1 text-zinc-400 hover:text-[#111111] rounded transition-colors shrink-0 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500">
                      <span className="font-medium text-zinc-700">{clip.voiceLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{clip.durationSec.toFixed(1)}s</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatFileSize(clip.sizeBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatSavedDate(clip.createdAt, lang)}</span>
                    </div>
                  </div>
                </div>

                {/* Interactive Audio Scrubber Bar */}
                <div className="space-y-1.5">
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={`Audio playback progress for ${clip.title}`}
                    aria-valuemin={0}
                    aria-valuemax={Number(clip.durationSec.toFixed(1))}
                    aria-valuenow={Number((isPlayingThis ? playCurrentSec : 0).toFixed(1))}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      handleSeekClip(clip, (e.clientX - rect.left) / rect.width);
                    }}
                    className="relative h-2.5 rounded-full bg-zinc-100 cursor-pointer overflow-hidden"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-[#E11D48] rounded-full transition-[width] duration-75"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono tabular-nums text-[11px] text-zinc-500">
                    <span>{formatTime(isPlayingThis ? playCurrentSec : 0)}</span>
                    <span>{formatTime(clip.durationSec)}</span>
                  </div>
                </div>

                {/* Saved Script Preview (if any) */}
                {clip.scriptText && (
                  <p className="text-xs text-zinc-600 bg-[#FAFAFA] border border-zinc-100 rounded-xl px-3.5 py-2.5 leading-relaxed line-clamp-3">
                    {clip.scriptText}
                  </p>
                )}

                {/* Bottom Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={() => {
                      playerRef.current?.pause();
                      setPlayingClipId(null);
                      onUseClipInVoiceover(clip);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.arUseInVoiceover}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={clip.url}
                      download={`${clip.title.replace(/[^\w\u1000-\u109F-]+/g, '_')}.${clip.extension}`}
                      title={t.voDownloadAudioOnly}
                      aria-label={t.voDownloadAudioOnly}
                      className="p-2 text-zinc-600 hover:text-[#111111] bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleDelete(clip.id)}
                      title={t.arDeleteClip}
                      aria-label={t.arDeleteClip}
                      className="p-2 text-zinc-500 hover:text-[#E11D48] bg-zinc-100 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
