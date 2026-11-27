import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  Download,
  Film,
  Headphones,
  Loader2,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  User,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import {
  UI_COPY,
  VOICE_PRESETS,
  type ExportResult,
  type Language,
  type PhotoItem,
  type RecapTone,
  type SavedAudioClip,
  type VoiceGender,
  type VoiceLanguage,
} from '../types';
import {
  base64ToAudioBlob,
  mergeVideoWithVoiceover,
  probeMediaDuration,
} from '../engine/voiceoverMuxer';
import type { SaveAudioClipInput } from '../engine/audioRoomDb';

export interface ActiveVoiceAsset {
  url: string;
  blob: Blob;
  durationSec: number;
  label: string;
  extension: string;
  mimeType: string;
  scriptText: string;
  voiceId: string;
  voiceLanguage: VoiceLanguage;
  voiceGender: VoiceGender | 'custom';
  tone: RecapTone;
  title: string;
  savedClipId: string | null;
}

interface VoiceoverStudioPageProps {
  lang: Language;
  sourceVideo: ExportResult | null;
  voiceAudio: ActiveVoiceAsset | null;
  savedAudioCount: number;
  loadedFromRoomNotice: string | null;
  studioTitle: string;
  studioPhotos: PhotoItem[];
  studioDurationSec: number;
  isRenderingStudioVideo: boolean;
  studioExportProgress: number;
  onChangeVoiceAudio: (next: ActiveVoiceAsset | null) => void;
  onSaveToAudioRoom: (input: SaveAudioClipInput) => Promise<SavedAudioClip>;
  onOpenAudioRoom: () => void;
  onDismissRoomNotice: () => void;
  onBackToStudio: () => void;
  onRenderStudioVideo: () => void;
  onUploadCustomVideo: (video: ExportResult) => void;
  onLanguageSwitch: (next: Language) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatSec(sec: number): string {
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

export function VoiceoverStudioPage({
  lang,
  sourceVideo,
  voiceAudio,
  savedAudioCount,
  loadedFromRoomNotice,
  studioTitle,
  studioPhotos,
  studioDurationSec,
  isRenderingStudioVideo,
  studioExportProgress,
  onChangeVoiceAudio,
  onSaveToAudioRoom,
  onOpenAudioRoom,
  onDismissRoomNotice,
  onBackToStudio,
  onRenderStudioVideo,
  onUploadCustomVideo,
  onLanguageSwitch,
}: VoiceoverStudioPageProps) {
  const t = UI_COPY[lang];

  // Voice & script state
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>(
    voiceAudio?.voiceLanguage ?? (lang === 'en' ? 'en' : 'my')
  );
  const [genderFilter, setGenderFilter] = useState<'all' | VoiceGender>('all');
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(
    voiceAudio && VOICE_PRESETS.some((v) => v.id === voiceAudio.voiceId)
      ? voiceAudio.voiceId
      : lang === 'en'
        ? 'en-male-recap'
        : 'my-female-warm'
  );
  const [tone, setTone] = useState<RecapTone>(voiceAudio?.tone ?? 'recap');
  const [scriptText, setScriptText] = useState<string>(
    voiceAudio?.scriptText ||
      (lang === 'en'
        ? 'Today, we flip back through moments that look quiet at first glance, yet carry a story worth remembering forever.'
        : 'ဒီနေ့မှာတော့ တစ်ပုံချင်းစီ ပြန်လှန်ကြည့်လိုက်တိုင်း ရင်ထဲနွေးထွေးသွားစေမယ့် မမေ့နိုင်စရာ အမှတ်တရဇာတ်လမ်းလေးကို ပြောပြပေးသွားမှာပါ။')
  );
  const [clipTitle, setClipTitle] = useState<string>(voiceAudio?.title ?? '');
  const [isSavingToRoom, setIsSavingToRoom] = useState(false);

  const [isWritingScript, setIsWritingScript] = useState(false);
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Duration sync & mixing parameters
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [startOffsetSec, setStartOffsetSec] = useState(0);
  const [voiceVolume, setVoiceVolume] = useState(1.1);
  const [videoVolume, setVideoVolume] = useState(0.2);

  // Synchronized preview playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [measuredVideoDur, setMeasuredVideoDur] = useState(0);

  // Final merged video export state
  const [isMerging, setIsMerging] = useState(false);
  const [mergeProgress, setMergeProgress] = useState(0);
  const [mergedResult, setMergedResult] = useState<ExportResult | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const mergeAbortRef = useRef<AbortController | null>(null);

  const videoDurationSec = useMemo(() => {
    if (measuredVideoDur > 0) return measuredVideoDur;
    if (sourceVideo && sourceVideo.durationSec > 0) return sourceVideo.durationSec;
    return Math.max(1, studioDurationSec);
  }, [measuredVideoDur, sourceVideo, studioDurationSec]);

  const rawAudioDurationSec = voiceAudio?.durationSec ?? 0;
  const effectiveAudioDurationSec =
    rawAudioDurationSec > 0 ? rawAudioDurationSec / Math.max(0.5, playbackRate) : 0;
  const audioEndSec = startOffsetSec + effectiveAudioDurationSec;
  const durationDiffSec = audioEndSec - videoDurationSec;

  const filteredVoices = useMemo(() => {
    return VOICE_PRESETS.filter(
      (v) => v.language === voiceLang && (genderFilter === 'all' || v.gender === genderFilter)
    );
  }, [voiceLang, genderFilter]);

  // Keep selected voice aligned with active voice language & gender filter
  useEffect(() => {
    if (!filteredVoices.some((v) => v.id === selectedVoiceId) && filteredVoices.length > 0) {
      setSelectedVoiceId(filteredVoices[0].id);
    }
  }, [filteredVoices, selectedVoiceId]);

  // Probe actual video duration whenever sourceVideo changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setMergedResult(null);
    setMergeError(null);
    if (!sourceVideo) {
      setMeasuredVideoDur(0);
      return;
    }
    setMeasuredVideoDur(sourceVideo.durationSec || 0);
    let active = true;
    void probeMediaDuration(sourceVideo.url, 'video').then(({ durationSec }) => {
      if (active && durationSec > 0) {
        setMeasuredVideoDur(durationSec);
      }
    });
    return () => {
      active = false;
    };
  }, [sourceVideo]);

  // Sync local title/script/rate cleanly whenever a clip is loaded from Audio Room or generated
  useEffect(() => {
    if (!voiceAudio) return;
    setClipTitle(voiceAudio.title);
    if (voiceAudio.savedClipId) {
      if (voiceAudio.scriptText) {
        setScriptText(voiceAudio.scriptText);
      }
      setVoiceLang(voiceAudio.voiceLanguage);
      setTone(voiceAudio.tone);
      if (VOICE_PRESETS.some((v) => v.id === voiceAudio.voiceId)) {
        setSelectedVoiceId(voiceAudio.voiceId);
      }
    }
  }, [voiceAudio]);

  // Cleanup merged video blob URL on replacement/unmount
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

  // Keep live audio/video properties synced when sliders move
  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.volume = clamp(videoVolume, 0, 1);
      v.muted = videoVolume <= 0.01;
    }
  }, [videoVolume]);

  useEffect(() => {
    const a = audioRef.current;
    if (a) {
      applyPreservesPitch(a);
      a.playbackRate = clamp(playbackRate, 0.5, 2.0);
      a.volume = clamp(voiceVolume, 0, 1);
    }
  }, [playbackRate, voiceVolume, voiceAudio]);

  // Lockstep synchronized preview loop (video drives master clock, audio follows startOffset & playbackRate)
  useEffect(() => {
    if (!isPlaying || !sourceVideo) return;

    let rafId = 0;

    const tick = () => {
      const v = videoRef.current;
      const a = audioRef.current;
      if (!v) return;

      const tNow = v.currentTime;
      setCurrentTimeSec(tNow);

      if (a && voiceAudio) {
        applyPreservesPitch(a);
        const rate = clamp(playbackRate, 0.5, 2.0);
        if (Math.abs(a.playbackRate - rate) > 0.005) {
          a.playbackRate = rate;
        }
        a.volume = clamp(voiceVolume, 0, 1);

        const targetAudioSec = (tNow - startOffsetSec) * rate;
        if (tNow < startOffsetSec) {
          if (!a.paused) a.pause();
          if (a.currentTime !== 0) a.currentTime = 0;
        } else if (targetAudioSec >= rawAudioDurationSec - 0.03) {
          if (!a.paused) a.pause();
        } else {
          if (Math.abs(a.currentTime - targetAudioSec) > 0.18) {
            a.currentTime = Math.max(0, targetAudioSec);
          }
          if (a.paused && !v.paused && !v.ended) {
            void a.play().catch(() => undefined);
          }
        }
      }

      if (v.ended) {
        setIsPlaying(false);
        audioRef.current?.pause();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    sourceVideo,
    voiceAudio,
    startOffsetSec,
    playbackRate,
    voiceVolume,
    rawAudioDurationSec,
  ]);

  const handleTogglePlay = useCallback(() => {
    const v = videoRef.current;
    const a = audioRef.current;
    if (!v || !sourceVideo) return;

    if (isPlaying) {
      v.pause();
      a?.pause();
      setIsPlaying(false);
    } else {
      if (v.ended || v.currentTime >= videoDurationSec - 0.08) {
        v.currentTime = 0;
        setCurrentTimeSec(0);
      }
      v.volume = clamp(videoVolume, 0, 1);
      v.muted = videoVolume <= 0.01;
      void v.play().then(() => {
        setIsPlaying(true);
      });
    }
  }, [isPlaying, sourceVideo, videoDurationSec, videoVolume]);

  const handleRestart = useCallback(() => {
    const v = videoRef.current;
    const a = audioRef.current;
    if (!v || !sourceVideo) return;

    v.currentTime = 0;
    if (a) {
      a.pause();
      a.currentTime = 0;
    }
    setCurrentTimeSec(0);
    v.volume = clamp(videoVolume, 0, 1);
    v.muted = videoVolume <= 0.01;
    void v.play().then(() => {
      setIsPlaying(true);
    });
  }, [sourceVideo, videoVolume]);

  const handleSeek = useCallback(
    (targetSec: number) => {
      const safe = clamp(targetSec, 0, videoDurationSec);
      setCurrentTimeSec(safe);
      if (videoRef.current) {
        videoRef.current.currentTime = safe;
      }
      const a = audioRef.current;
      if (a && voiceAudio) {
        const audioPos = (safe - startOffsetSec) * playbackRate;
        if (audioPos < 0) {
          a.pause();
          a.currentTime = 0;
        } else if (audioPos >= rawAudioDurationSec) {
          a.pause();
          a.currentTime = rawAudioDurationSec;
        } else {
          a.currentTime = audioPos;
        }
      }
    },
    [videoDurationSec, voiceAudio, startOffsetSec, playbackRate, rawAudioDurationSec]
  );

  const handleAutoFitAudioToVideo = useCallback(() => {
    if (!voiceAudio || rawAudioDurationSec <= 0 || videoDurationSec <= 0) return;

    // Fit cleanly from startOffsetSec if possible; otherwise reset startOffsetSec to 0 for best natural speed
    let nextOffset = startOffsetSec;
    let available = videoDurationSec - nextOffset;
    if (available < 0.8 || rawAudioDurationSec / available > 1.75) {
      nextOffset = 0;
      available = videoDurationSec;
    }

    const idealRate = clamp(
      Math.round((rawAudioDurationSec / Math.max(0.5, available)) * 100) / 100,
      0.65,
      1.75
    );
    setStartOffsetSec(nextOffset);
    setPlaybackRate(idealRate);
    setMergedResult(null);
  }, [voiceAudio, rawAudioDurationSec, videoDurationSec, startOffsetSec]);

  const handleAutoWriteScript = async () => {
    setIsWritingScript(true);
    setVoiceError(null);
    try {
      const captions = studioPhotos
        .map((p) => p.caption.trim() || p.name.trim())
        .filter(Boolean);

      const res = await fetch('/api/voiceover/generate-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceLanguage: voiceLang,
          tone,
          videoDurationSec,
          title: studioTitle,
          captions,
        }),
      });
      const data = (await res.json()) as { script?: string; error?: string };
      if (!res.ok || !data.script) {
        throw new Error(data.error || 'Could not generate recap script.');
      }
      setScriptText(data.script);
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Script generation failed.');
    } finally {
      setIsWritingScript(false);
    }
  };

  const handleGenerateVoice = async () => {
    const trimmed = scriptText.trim();
    if (!trimmed) {
      setVoiceError(
        lang === 'my'
          ? 'အသံဖန်တီးရန် ဇာတ်ကြောင်းစာသား အရင်ရေးထည့်ပါ။'
          : 'Please enter narration text first.'
      );
      return;
    }

    setIsGeneratingVoice(true);
    setVoiceError(null);
    setMergedResult(null);

    try {
      const res = await fetch('/api/voiceover/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          voiceId: selectedVoiceId,
          tone,
          targetDurationSec: videoDurationSec,
        }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        durationSec?: number;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Could not synthesize voiceover.');
      }

      const { blob, url } = base64ToAudioBlob(data.audioBase64, data.mimeType || 'audio/wav');
      const probed = await probeMediaDuration(url, 'audio');
      const exactDuration =
        probed.durationSec > 0 ? probed.durationSec : data.durationSec || 5;

      const preset = VOICE_PRESETS.find((v) => v.id === selectedVoiceId);
      const label = preset ? (lang === 'my' ? preset.nameMy : preset.nameEn) : 'Movie Recap';
      const defaultTitle =
        trimmed.length > 36 ? `${trimmed.slice(0, 36).trim()}…` : trimmed || label;

      onChangeVoiceAudio({
        url,
        blob,
        durationSec: exactDuration,
        label,
        extension: 'wav',
        mimeType: data.mimeType || 'audio/wav',
        scriptText: trimmed,
        voiceId: selectedVoiceId,
        voiceLanguage: preset?.language ?? voiceLang,
        voiceGender: preset?.gender ?? 'female',
        tone,
        title: defaultTitle,
        savedClipId: null,
      });
      setClipTitle(defaultTitle);
      onDismissRoomNotice();

      // Automatically compute gentle auto-fit speed if audio is longer than video
      setStartOffsetSec(0);
      if (exactDuration > videoDurationSec && videoDurationSec > 0) {
        const autoRate = clamp(
          Math.round((exactDuration / videoDurationSec) * 100) / 100,
          0.65,
          1.75
        );
        setPlaybackRate(autoRate);
      } else {
        setPlaybackRate(1.0);
      }
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice generation failed.');
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  const handleSaveCurrentToRoom = async () => {
    if (!voiceAudio || isSavingToRoom) return;
    setIsSavingToRoom(true);
    setVoiceError(null);
    try {
      const finalTitle = clipTitle.trim() || voiceAudio.title || voiceAudio.label;
      const saved = await onSaveToAudioRoom({
        title: finalTitle,
        scriptText: voiceAudio.scriptText || scriptText.trim(),
        voiceId: voiceAudio.voiceId,
        voiceLabel: voiceAudio.label,
        voiceLanguage: voiceAudio.voiceLanguage,
        voiceGender: voiceAudio.voiceGender,
        tone: voiceAudio.tone,
        durationSec: voiceAudio.durationSec,
        mimeType: voiceAudio.mimeType,
        extension: voiceAudio.extension,
        sizeBytes: voiceAudio.blob.size,
        blob: voiceAudio.blob,
      });
      onChangeVoiceAudio({
        ...voiceAudio,
        title: saved.title,
        savedClipId: saved.id,
      });
    } catch {
      setVoiceError(
        lang === 'my'
          ? 'Audio Room တွင် သိမ်းဆည်းရာတွင် အခက်အခဲရှိပါသည်။ ထပ်မံကြိုးစားပါ။'
          : 'Could not save audio clip to Audio Room. Please try again.'
      );
    } finally {
      setIsSavingToRoom(false);
    }
  };

  const handleUploadCustomVideoFile = async (file: File) => {
    const url = URL.createObjectURL(file);
    const probed = await probeMediaDuration(url, 'video');
    const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
    onUploadCustomVideo({
      url,
      blob: file,
      mimeType: file.type || 'video/mp4',
      extension: ext,
      sizeBytes: file.size,
      durationSec: probed.durationSec || 10,
    });
  };

  const handleUploadCustomAudioFile = async (file: File) => {
    setVoiceError(null);
    setMergedResult(null);
    onDismissRoomNotice();
    const url = URL.createObjectURL(file);
    const probed = await probeMediaDuration(url, 'audio');
    const ext = file.name.split('.').pop()?.toLowerCase() || 'mp3';
    const baseTitle = file.name.replace(/\.[^.]+$/, '') || file.name;
    onChangeVoiceAudio({
      url,
      blob: file,
      durationSec: probed.durationSec || 5,
      label: file.name,
      extension: ext,
      mimeType: file.type || 'audio/mpeg',
      scriptText: '',
      voiceId: 'custom-upload',
      voiceLanguage: voiceLang,
      voiceGender: 'custom',
      tone,
      title: baseTitle,
      savedClipId: null,
    });
    setClipTitle(baseTitle);
    setStartOffsetSec(0);
    setPlaybackRate(1.0);
  };

  const handleStartMerge = async () => {
    if (!sourceVideo || !voiceAudio || isMerging) return;

    // Pause live preview before recording muxed stream
    videoRef.current?.pause();
    audioRef.current?.pause();
    setIsPlaying(false);

    const controller = new AbortController();
    mergeAbortRef.current = controller;

    setIsMerging(true);
    setMergeProgress(0);
    setMergeError(null);
    setMergedResult(null);

    try {
      const result = await mergeVideoWithVoiceover(
        {
          videoUrl: sourceVideo.url,
          voiceUrl: voiceAudio.url,
          videoDurationSec,
          startOffsetSec,
          playbackRate,
          voiceVolume,
          videoVolume,
        },
        (ratio) => setMergeProgress(ratio),
        controller.signal
      );
      setMergedResult(result);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setMergeError(
          err instanceof Error ? err.message : 'Failed to merge video and voiceover.'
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

  // Visual dual-track timeline scaling
  const timelineMaxSec = Math.max(videoDurationSec, audioEndSec, 1);
  const videoBarWidthPct = (videoDurationSec / timelineMaxSec) * 100;
  const audioLeftPct = (startOffsetSec / timelineMaxSec) * 100;
  const audioWidthPct = (effectiveAudioDurationSec / timelineMaxSec) * 100;
  const playheadPct = clamp((currentTimeSec / timelineMaxSec) * 100, 0, 100);

  const isSyncedMatch = voiceAudio && Math.abs(durationDiffSec) <= 0.35;
  const isAudioOverflow = voiceAudio && durationDiffSec > 0.35;

  const toneOptions: { id: RecapTone; label: string }[] = [
    { id: 'recap', label: t.voToneRecap },
    { id: 'emotional', label: t.voToneEmotional },
    { id: 'suspense', label: t.voToneSuspense },
    { id: 'casual', label: t.voToneCasual },
  ];

  return (
    <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 lg:px-8 py-8 space-y-7">
      {/* Hidden file pickers for custom video & custom audio */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadCustomVideoFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadCustomAudioFile(f);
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
            {t.voPageTitle}
          </h1>
          <p className="text-sm sm:text-[15px] text-zinc-600 leading-relaxed">
            {t.voPageSubtitle}
          </p>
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

      {/* 2-Column Voiceover Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 Columns: Voice Selector, Movie Recap Script & Duration Sync */}
        <div className="lg:col-span-7 space-y-6 order-2 lg:order-1">
          {/* Section 01: Movie Recap Voice & Script */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-6">
            <h2 className="font-display text-lg font-semibold tracking-tight text-[#111111]">
              {t.voScriptSectionTitle}
            </h2>

            {/* Voice Language + Gender Filter Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-600">
                  {t.voVoiceLangLabel}
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-zinc-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setVoiceLang('my')}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      voiceLang === 'my'
                        ? 'bg-[#111111] text-white shadow-sm'
                        : 'text-zinc-600 hover:text-[#111111]'
                    }`}
                  >
                    {t.voLangMy}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceLang('en')}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      voiceLang === 'en'
                        ? 'bg-[#111111] text-white shadow-sm'
                        : 'text-zinc-600 hover:text-[#111111]'
                    }`}
                  >
                    {t.voLangEn}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-600">
                  {lang === 'my' ? 'အသံအမျိုးအစား (မိန်းကလေး / ယောကျာ်းလေး)' : 'Voice Gender'}
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setGenderFilter('all')}
                    className={`px-2 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      genderFilter === 'all'
                        ? 'bg-white text-[#111111] shadow-sm'
                        : 'text-zinc-600 hover:text-[#111111]'
                    }`}
                  >
                    {t.voGenderAll}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenderFilter('female')}
                    className={`px-2 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      genderFilter === 'female'
                        ? 'bg-[#E11D48] text-white shadow-sm'
                        : 'text-zinc-600 hover:text-[#111111]'
                    }`}
                  >
                    {t.voGenderFemale}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenderFilter('male')}
                    className={`px-2 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      genderFilter === 'male'
                        ? 'bg-[#111111] text-white shadow-sm'
                        : 'text-zinc-600 hover:text-[#111111]'
                    }`}
                  >
                    {t.voGenderMale}
                  </button>
                </div>
              </div>
            </div>

            {/* Voice Personas Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredVoices.map((voice) => {
                const active = selectedVoiceId === voice.id;
                return (
                  <button
                    key={voice.id}
                    type="button"
                    onClick={() => setSelectedVoiceId(voice.id)}
                    className={`text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                      active
                        ? 'border-[#E11D48] bg-[#E11D48]/[0.04] ring-1 ring-[#E11D48]'
                        : 'border-zinc-200 hover:border-zinc-300 bg-white'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[#E11D48] text-white'
                          : voice.gender === 'female'
                            ? 'bg-rose-50 text-[#E11D48]'
                            : 'bg-zinc-100 text-zinc-700'
                      }`}
                    >
                      <User className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#111111] truncate">
                        {lang === 'my' ? voice.nameMy : voice.nameEn}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                        {lang === 'my' ? voice.tagMy : voice.tagEn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Movie Recap Style Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-zinc-600">
                {t.voToneLabel}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {toneOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTone(opt.id)}
                    className={`px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                      tone === opt.id
                        ? 'border-[#111111] bg-[#111111] text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Movie Recap Script Textarea + Auto-Write */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="recap-script"
                  className="text-xs font-medium text-zinc-600"
                >
                  {t.voScriptLabel}
                </label>
                <button
                  type="button"
                  onClick={() => void handleAutoWriteScript()}
                  disabled={isWritingScript}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111111] bg-zinc-100 hover:bg-zinc-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isWritingScript ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#E11D48]" aria-hidden="true" />
                  )}
                  <span>{isWritingScript ? t.voWritingScript : t.voAutoWriteBtn}</span>
                </button>
              </div>

              <textarea
                id="recap-script"
                rows={4}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                placeholder={
                  voiceLang === 'my' ? t.voScriptPlaceholderMy : t.voScriptPlaceholderEn
                }
                className="w-full rounded-xl border border-zinc-200 bg-[#FAFAFA] focus:bg-white px-4 py-3 text-sm text-[#111111] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#E11D48]/30 focus:border-[#E11D48] resize-y"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleGenerateVoice()}
                    disabled={isGeneratingVoice || !scriptText.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-zinc-300 disabled:text-zinc-500 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isGeneratingVoice ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Mic className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {isGeneratingVoice ? t.voGeneratingVoice : t.voGenerateVoiceBtn}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.voUploadAudioBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenAudioRoom}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#111111] bg-zinc-100 hover:bg-zinc-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#E11D48]" aria-hidden="true" />
                    <span>
                      {t.voPickFromRoomBtn}
                      {savedAudioCount > 0 ? ` (${savedAudioCount})` : ''}
                    </span>
                  </button>
                </div>

                <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                  {scriptText.length} / 2500
                </span>
              </div>

              {loadedFromRoomNotice && (
                <div className="flex items-center justify-between gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                  <span>{loadedFromRoomNotice}</span>
                  <button
                    type="button"
                    onClick={onDismissRoomNotice}
                    aria-label="Dismiss notice"
                    className="p-0.5 text-emerald-700 hover:text-emerald-950 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {voiceError && (
                <p
                  className="text-xs text-[#E11D48] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 leading-relaxed"
                  role="alert"
                >
                  {voiceError}
                </p>
              )}

              {/* Active Voiceover Ready + Save to Audio Room Bar */}
              {voiceAudio && (
                <div className="rounded-xl border border-zinc-200 bg-[#FAFAFA] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#111111]">
                        {t.voActiveAudioReady} ·{' '}
                        <span className="font-mono tabular-nums text-[#E11D48]">
                          {voiceAudio.durationSec.toFixed(1)}s
                        </span>
                      </p>
                      <p className="text-[11px] text-zinc-500 truncate">{voiceAudio.label}</p>
                    </div>
                    <audio
                      controls
                      src={voiceAudio.url}
                      className="h-8 max-w-[220px] sm:max-w-[260px]"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-zinc-200/80">
                    <input
                      type="text"
                      value={clipTitle}
                      onChange={(e) => {
                        setClipTitle(e.target.value);
                        if (voiceAudio.savedClipId) {
                          onChangeVoiceAudio({ ...voiceAudio, savedClipId: null });
                        }
                      }}
                      placeholder={t.voClipTitlePlaceholder}
                      className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg text-[#111111] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#E11D48]/30 focus:border-[#E11D48]"
                    />

                    {voiceAudio.savedClipId ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0">
                          <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t.voSavedToRoom}</span>
                        </span>
                        <button
                          type="button"
                          onClick={onOpenAudioRoom}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111111] bg-white border border-zinc-200 hover:border-zinc-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t.voOpenAudioRoom}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleSaveCurrentToRoom()}
                        disabled={isSavingToRoom}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#111111] hover:bg-zinc-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isSavingToRoom ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{t.voSaveToRoomBtn}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 02: Duration Sync & Volume Controls */}
          <section className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#E11D48]" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold tracking-tight text-[#111111]">
                  {t.voSyncSectionTitle}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  setPlaybackRate(1.0);
                  setStartOffsetSec(0);
                  setVoiceVolume(1.1);
                  setVideoVolume(0.2);
                  setMergedResult(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-[#111111] border border-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>{t.voResetSyncBtn}</span>
              </button>
            </div>

            {/* 3 Duration Metrics */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#FAFAFA] border border-zinc-200/80 p-3">
                <p className="text-[11px] text-zinc-500">{t.voVideoDurationLabel}</p>
                <p className="font-mono tabular-nums text-base font-bold text-[#111111] mt-0.5">
                  {videoDurationSec.toFixed(1)}s
                </p>
              </div>
              <div className="rounded-xl bg-[#FAFAFA] border border-zinc-200/80 p-3">
                <p className="text-[11px] text-zinc-500">{t.voAudioRawLabel}</p>
                <p className="font-mono tabular-nums text-base font-bold text-zinc-700 mt-0.5">
                  {rawAudioDurationSec > 0 ? `${rawAudioDurationSec.toFixed(1)}s` : '—'}
                </p>
              </div>
              <div className="rounded-xl bg-[#FAFAFA] border border-zinc-200/80 p-3">
                <p className="text-[11px] text-zinc-500">{t.voAudioSyncedLabel}</p>
                <p
                  className={`font-mono tabular-nums text-base font-bold mt-0.5 ${
                    isAudioOverflow
                      ? 'text-amber-600'
                      : isSyncedMatch
                        ? 'text-emerald-600'
                        : 'text-[#E11D48]'
                  }`}
                >
                  {effectiveAudioDurationSec > 0
                    ? `${effectiveAudioDurationSec.toFixed(1)}s`
                    : '—'}
                </p>
              </div>
            </div>

            {/* Visual Dual-Track Timeline */}
            <div className="rounded-xl bg-[#F4F4F5] p-4 space-y-3">
              <div className="relative space-y-2.5">
                {/* Video Track */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-600">
                    <span className="font-medium">{t.voTrackVideo}</span>
                    <span className="font-mono tabular-nums">
                      0.0s — {videoDurationSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="relative h-6 rounded-lg bg-zinc-200/80 overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#111111] rounded-lg flex items-center px-2.5 text-[10px] font-mono text-white/90"
                      style={{ width: `${videoBarWidthPct}%` }}
                    >
                      {videoDurationSec.toFixed(1)}s
                    </div>
                  </div>
                </div>

                {/* Voiceover Track */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-600">
                    <span className="font-medium truncate">
                      {t.voTrackAudio}
                      {voiceAudio ? ` · ${voiceAudio.label}` : ''}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {voiceAudio
                        ? `${startOffsetSec.toFixed(1)}s — ${audioEndSec.toFixed(1)}s (${playbackRate.toFixed(2)}x)`
                        : '—'}
                    </span>
                  </div>
                  <div className="relative h-6 rounded-lg bg-zinc-200/80 overflow-hidden">
                    {voiceAudio && (
                      <div
                        className={`absolute inset-y-0 rounded-lg flex items-center px-2.5 text-[10px] font-mono text-white transition-all ${
                          isAudioOverflow ? 'bg-amber-600' : 'bg-[#E11D48]'
                        }`}
                        style={{
                          left: `${audioLeftPct}%`,
                          width: `${Math.max(4, audioWidthPct)}%`,
                        }}
                      >
                        {effectiveAudioDurationSec.toFixed(1)}s
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Playhead */}
                {sourceVideo && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-5 bottom-0 w-0.5 bg-[#E11D48]"
                    style={{ left: `${playheadPct}%` }}
                  />
                )}
              </div>

              {/* Sync Feedback + Auto-Fit CTA */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-zinc-200/80">
                <p className="text-xs text-zinc-600">
                  {!voiceAudio
                    ? lang === 'my'
                      ? 'အပေါ်တွင် Movie Recap အသံဖန်တီးပြီးပါက ဗီဒီယိုကြာချိန်နှင့် ချိန်ညှိနိုင်ပါမည်။'
                      : 'Generate or upload a voiceover above to align it with your video.'
                    : isSyncedMatch
                      ? t.voSyncMatched
                      : isAudioOverflow
                        ? t.voSyncLonger
                        : t.voSyncShorter}
                </p>
                <button
                  type="button"
                  onClick={handleAutoFitAudioToVideo}
                  disabled={!voiceAudio}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111111] hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.voAutoFitBtn}</span>
                </button>
              </div>
            </div>

            {/* Precision Sliders + Stepper Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Speed (Pitch Preserved) */}
              <div className="rounded-xl border border-zinc-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#111111]">{t.voSpeedLabel}</span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#E11D48]">
                    {playbackRate.toFixed(2)}x
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPlaybackRate((r) => clamp(Math.round((r - 0.05) * 100) / 100, 0.65, 1.75));
                      setMergedResult(null);
                    }}
                    disabled={!voiceAudio}
                    aria-label="Decrease speed"
                    className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={0.65}
                    max={1.75}
                    step={0.01}
                    value={playbackRate}
                    disabled={!voiceAudio}
                    onChange={(e) => {
                      setPlaybackRate(Number(e.target.value));
                      setMergedResult(null);
                    }}
                    className="flex-1 accent-[#E11D48]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPlaybackRate((r) => clamp(Math.round((r + 0.05) * 100) / 100, 0.65, 1.75));
                      setMergedResult(null);
                    }}
                    disabled={!voiceAudio}
                    aria-label="Increase speed"
                    className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Start Delay Offset */}
              <div className="rounded-xl border border-zinc-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#111111]">{t.voOffsetLabel}</span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#111111]">
                    +{startOffsetSec.toFixed(1)}s
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStartOffsetSec((s) =>
                        clamp(Math.round((s - 0.2) * 10) / 10, 0, Math.max(0, videoDurationSec - 0.5))
                      );
                      setMergedResult(null);
                    }}
                    disabled={!voiceAudio}
                    aria-label="Decrease start delay"
                    className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.5, Number((videoDurationSec - 0.5).toFixed(1)))}
                    step={0.1}
                    value={startOffsetSec}
                    disabled={!voiceAudio}
                    onChange={(e) => {
                      setStartOffsetSec(Number(e.target.value));
                      setMergedResult(null);
                    }}
                    className="flex-1 accent-[#E11D48]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setStartOffsetSec((s) =>
                        clamp(Math.round((s + 0.2) * 10) / 10, 0, Math.max(0, videoDurationSec - 0.5))
                      );
                      setMergedResult(null);
                    }}
                    disabled={!voiceAudio}
                    aria-label="Increase start delay"
                    className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Voiceover Volume */}
              <div className="rounded-xl border border-zinc-200 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#111111] flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-[#E11D48]" aria-hidden="true" />
                    <span>{t.voVoiceVolLabel}</span>
                  </span>
                  <span className="font-mono tabular-nums text-xs text-zinc-600">
                    {Math.round(voiceVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={voiceVolume}
                  onChange={(e) => {
                    setVoiceVolume(Number(e.target.value));
                    setMergedResult(null);
                  }}
                  className="w-full accent-[#E11D48]"
                />
              </div>

              {/* Original Video Volume */}
              <div className="rounded-xl border border-zinc-200 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#111111]">{t.voVideoVolLabel}</span>
                  <span className="font-mono tabular-nums text-xs text-zinc-600">
                    {Math.round(videoVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={videoVolume}
                  onChange={(e) => {
                    setVideoVolume(Number(e.target.value));
                    setMergedResult(null);
                  }}
                  className="w-full accent-[#111111]"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right 5 Columns: Sticky Synchronized Video Preview & Final Merge Export */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5 order-1 lg:order-2">
          {/* Synchronized Player Card */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold tracking-tight text-[#111111]">
                {t.voPreviewTitle}
              </h2>
              {sourceVideo && (
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="text-xs font-medium text-zinc-600 hover:text-[#111111] underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.voReplaceVideoBtn}
                </button>
              )}
            </div>

            {!sourceVideo ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-[#FAFAFA] p-6 text-center space-y-4">
                <div className="w-11 h-11 rounded-xl bg-zinc-200/80 text-zinc-700 flex items-center justify-center mx-auto">
                  <Film className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#111111]">{t.voNoVideoTitle}</p>
                  <p className="text-xs text-zinc-500 leading-relaxed">{t.voNoVideoDesc}</p>
                </div>

                {isRenderingStudioVideo ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#111111]">{t.exportingLabel}</span>
                      <span className="font-mono tabular-nums text-zinc-600">
                        {Math.round(studioExportProgress * 100)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-200 overflow-hidden">
                      <div
                        className="h-full bg-[#E11D48] transition-[width] duration-100"
                        style={{ width: `${Math.round(studioExportProgress * 100)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onRenderStudioVideo}
                      disabled={studioPhotos.length === 0}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-zinc-300 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.voRenderFromStudio}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-[#111111] bg-white border border-zinc-200 hover:border-zinc-300 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.voUploadVideoBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="bg-[#F4F4F5] rounded-xl p-3 flex justify-center">
                  <video
                    ref={videoRef}
                    src={sourceVideo.url}
                    playsInline
                    onClick={handleTogglePlay}
                    onEnded={() => {
                      setIsPlaying(false);
                      audioRef.current?.pause();
                    }}
                    className="max-h-[420px] w-auto max-w-full rounded-xl bg-zinc-950 shadow-md cursor-pointer"
                  />
                </div>

                {/* Hidden synced voiceover audio element */}
                {voiceAudio && (
                  <audio ref={audioRef} src={voiceAudio.url} preload="auto" />
                )}

                {/* Interactive Scrubber */}
                <div className="space-y-2.5">
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Synchronized timeline scrubber"
                    aria-valuemin={0}
                    aria-valuemax={Number(videoDurationSec.toFixed(1))}
                    aria-valuenow={Number(currentTimeSec.toFixed(1))}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                      handleSeek(ratio * videoDurationSec);
                    }}
                    className="relative h-3 rounded-full bg-zinc-100 cursor-pointer overflow-hidden"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-[#E11D48] rounded-full"
                      style={{
                        width: `${clamp((currentTimeSec / Math.max(0.1, videoDurationSec)) * 100, 0, 100)}%`,
                      }}
                    />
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
                        onClick={handleRestart}
                        title={t.restart}
                        aria-label={t.restart}
                        className="p-2 text-zinc-600 hover:text-[#111111] hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="font-mono tabular-nums text-xs text-zinc-500">
                      <span className="text-[#111111] font-medium">
                        {formatSec(currentTimeSec)}
                      </span>{' '}
                      / {formatSec(videoDurationSec)}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Final Merge & Export Card */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold tracking-tight text-[#111111]">
                {t.voMergeBtn}
              </h3>
              {voiceAudio && (
                <a
                  href={voiceAudio.url}
                  download={`momoreel-recap-voice.${voiceAudio.extension}`}
                  className="text-xs font-medium text-zinc-600 hover:text-[#111111] underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  {t.voDownloadAudioOnly}
                </a>
              )}
            </div>

            {isMerging ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111111]">{t.voMergingLabel}</span>
                  <span className="font-mono tabular-nums text-zinc-600">
                    {Math.round(mergeProgress * 100)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                  <div
                    className="h-full bg-[#E11D48] transition-[width] duration-100"
                    style={{ width: `${Math.round(mergeProgress * 100)}%` }}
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
                disabled={!sourceVideo || !voiceAudio}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-zinc-200 disabled:text-zinc-500 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>{t.voMergeBtn}</span>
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
                  <span className="font-medium text-[#111111]">{t.voMergedReady}</span>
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

                <a
                  href={mergedResult.url}
                  download={`momoreel-recap-voiced.${mergedResult.extension}`}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#111111] hover:bg-zinc-800 rounded-xl transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{t.voDownloadFinal}</span>
                </a>
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
