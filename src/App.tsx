/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DESK_PRESETS,
  HAND_PRESETS,
  SAMPLE_PHOTOS,
  UI_COPY,
  type AppPage,
  type CanvasInteractMode,
  type ExportResult,
  type Language,
  type PhotoItem,
  type SavedAudioClip,
  type VideoMakerClip,
  type VideoSettings,
} from './types';
import { LivePreviewAudio } from './engine/audioEngine';
import {
  deleteAudioClipFromRoom,
  listSavedAudioClips,
  renameAudioClipInRoom,
  saveAudioClipToRoom,
  type SaveAudioClipInput,
} from './engine/audioRoomDb';
import { processHandChromaKey } from './engine/handProcessor';
import { extractPdfPagesAsImages } from './engine/pdfExtractor';
import {
  exportShortVideo,
  getTotalDuration,
  type LoadedMedia,
} from './engine/videoRenderer';
import { TopBar } from './components/TopBar';
import {
  PhotoQueuePanel,
  type PdfImportNotice,
  type PdfImportProgress,
} from './components/PhotoQueuePanel';
import { StyleControlsPanel } from './components/StyleControlsPanel';
import { PreviewStage } from './components/PreviewStage';
import {
  VoiceoverStudioPage,
  type ActiveVoiceAsset,
} from './components/VoiceoverStudioPage';
import { AudioRoomPage } from './components/AudioRoomPage';
import { VideoMakerPage } from './components/VideoMakerPage';

const DEFAULT_SETTINGS: VideoSettings = {
  handType: 'woman',
  displayMode: 'tablet',
  deskId: 'oak',
  swipeStyle: 'slide',
  aspectRatio: '9:16',
  photoFit: 'cover',
  secondsPerPhoto: 3.4,
  titleText: 'အမှတ်တရလေးများ',
  enableAudio: true,
  enableHearts: true,
  armLength: 1.0,
  handScale: 1.0,
  customDeskUrl: null,
  deskText: '',
  deskTextSize: 32,
  deskTextColor: '#FFFFFF',
  deskTextX: 50,
  deskTextY: 6,
  bookPageAspect: 'auto',
  bookScale: 1.0,
  bookWidthScale: 1.0,
  bookHeightScale: 1.0,
  bookCoverStyle: 'classic',
  bookCoverColor: '#2B2522',
  bookBorderWidth: 10,
  bookAutoBwPage: true,
};

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export default function App() {
  const [lang, setLang] = useState<Language>('my');
  const [activePage, setActivePage] = useState<AppPage>('studio');
  const [photos, setPhotos] = useState<PhotoItem[]>(SAMPLE_PHOTOS);
  const [settings, setSettings] = useState<VideoSettings>(DEFAULT_SETTINGS);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [liveSoundEnabled, setLiveSoundEnabled] = useState(false);
  const [interactMode, setInteractMode] = useState<CanvasInteractMode>('play');

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [pdfImportProgress, setPdfImportProgress] = useState<PdfImportProgress | null>(null);
  const [pdfImportNotice, setPdfImportNotice] = useState<PdfImportNotice | null>(null);
  const [savedAudioClips, setSavedAudioClips] = useState<SavedAudioClip[]>([]);
  const [activeVoiceAsset, setActiveVoiceAsset] = useState<ActiveVoiceAsset | null>(null);
  const [loadedFromRoomNotice, setLoadedFromRoomNotice] = useState<string | null>(null);
  const [makerClips, setMakerClips] = useState<VideoMakerClip[]>([]);

  const [mediaVersion, setMediaVersion] = useState(0);
  const [handPreviews, setHandPreviews] = useState<Record<string, string>>({});
  const mediaRef = useRef<LoadedMedia>({ desks: {}, hands: {}, photos: {} });
  const audioRef = useRef<LivePreviewAudio | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const prevFoleyRef = useRef<{ slideIdx: number; acted: boolean; hearted: boolean }>({
    slideIdx: -1,
    acted: false,
    hearted: false,
  });

  const t = UI_COPY[lang];
  const totalDuration = getTotalDuration(photos.length, settings.secondsPerPhoto);
  const activeSlideIndex =
    photos.length === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            photos.length - 1,
            Math.floor(Math.max(0, currentTimeSec) / Math.max(0.1, settings.secondsPerPhoto))
          )
        );

  // Preload all 3 overhead desk surfaces once
  useEffect(() => {
    let active = true;
    DESK_PRESETS.forEach((desk) => {
      if (mediaRef.current.desks[desk.id]) return;
      void loadHtmlImage(desk.imageUrl).then((img) => {
        if (!active) return;
        mediaRef.current.desks[desk.id] = img;
        setMediaVersion((v) => v + 1);
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Load user-uploaded custom tabletop background image & clean up previous blob URLs
  useEffect(() => {
    const customUrl = settings.customDeskUrl;
    if (!customUrl) {
      mediaRef.current.desks['custom'] = null;
      setMediaVersion((v) => v + 1);
      return;
    }

    let active = true;
    void loadHtmlImage(customUrl).then((img) => {
      if (!active) return;
      mediaRef.current.desks['custom'] = img;
      setMediaVersion((v) => v + 1);
    });

    return () => {
      active = false;
      if (customUrl.startsWith('blob:')) {
        URL.revokeObjectURL(customUrl);
      }
    };
  }, [settings.customDeskUrl]);

  // Preload & VFX chroma-key all 6 studio hands once into transparent canvases + thumbnails
  useEffect(() => {
    let active = true;
    HAND_PRESETS.forEach((hand) => {
      if (mediaRef.current.hands[hand.id]) return;
      void loadHtmlImage(hand.imageUrl).then((img) => {
        if (!active || !img) return;
        const processed = processHandChromaKey(img);
        mediaRef.current.hands[hand.id] = processed;
        setHandPreviews((prev) => ({ ...prev, [hand.id]: processed.previewDataUrl }));
        setMediaVersion((v) => v + 1);
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Preload uploaded & sample memory photos
  useEffect(() => {
    let active = true;
    const validIds = new Set(photos.map((p) => p.id));

    Object.keys(mediaRef.current.photos).forEach((id) => {
      if (!validIds.has(id)) {
        delete mediaRef.current.photos[id];
      }
    });

    photos.forEach((photo) => {
      if (mediaRef.current.photos[photo.id]) return;
      void loadHtmlImage(photo.url).then((img) => {
        if (!active) return;
        mediaRef.current.photos[photo.id] = img;
        setMediaVersion((v) => v + 1);
      });
    });

    return () => {
      active = false;
    };
  }, [photos]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      exportAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (exportResult?.url) {
        URL.revokeObjectURL(exportResult.url);
      }
    };
  }, [exportResult]);

  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new LivePreviewAudio();
    }
    if (activePage === 'studio' && liveSoundEnabled && isPlaying && !isExporting && photos.length > 0) {
      audioRef.current.start();
    } else {
      audioRef.current.stop();
    }
  }, [activePage, liveSoundEnabled, isPlaying, isExporting, photos.length]);

  // Smooth 60fps preview loop with synchronized mode-specific foley (paused while on Voiceover page)
  useEffect(() => {
    if (activePage !== 'studio' || !isPlaying || isExporting || photos.length === 0) return;

    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = Math.max(0, Math.min((now - lastTs) / 1000, 0.1));
      lastTs = now;

      setCurrentTimeSec((prev) => {
        const safeTotal = Math.max(0.1, totalDuration);
        const rawNext = Math.max(0, prev) + dt;
        const next = ((rawNext % safeTotal) + safeTotal) % safeTotal;

        if (liveSoundEnabled && audioRef.current) {
          const safeDur = Math.max(0.1, settings.secondsPerPhoto);
          const idx = Math.max(0, Math.min(photos.length - 1, Math.floor(next / safeDur)));
          const localProgress = (next - idx * safeDur) / safeDur;

          if (prevFoleyRef.current.slideIdx !== idx) {
            prevFoleyRef.current = { slideIdx: idx, acted: false, hearted: false };
          }
          if (
            !prevFoleyRef.current.hearted &&
            settings.displayMode === 'tablet' &&
            settings.enableHearts &&
            photos[idx]?.liked &&
            localProgress >= 0.34
          ) {
            prevFoleyRef.current.hearted = true;
            audioRef.current.playHeart();
          }

          const actionTrigger = settings.displayMode === 'tablet' ? 0.71 : 0.64;
          if (!prevFoleyRef.current.acted && photos.length > 1 && localProgress >= actionTrigger) {
            prevFoleyRef.current.acted = true;
            audioRef.current.playAction(settings.displayMode);
          }
        }

        return next;
      });

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    activePage,
    isPlaying,
    isExporting,
    photos,
    totalDuration,
    liveSoundEnabled,
    settings.secondsPerPhoto,
    settings.enableHearts,
    settings.displayMode,
  ]);

  const handleSettingChange = useCallback(
    <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));

      // If user already uploaded 1 color photo and switches into Book mode with Auto B&W enabled,
      // automatically append its Black & White only page so the book immediately has a B&W page pair.
      if (key === 'displayMode' && value === 'book' && settings.bookAutoBwPage) {
        setPhotos((prev) => {
          if (prev.length === 1 && !prev[0].isSample && !prev[0].isBlackAndWhite) {
            const first = prev[0];
            return [
              first,
              {
                ...first,
                id: `user-bw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                name: `${first.name} (B&W)`,
                liked: false,
                isBlackAndWhite: true,
              },
            ];
          }
          return prev;
        });
      }
    },
    [settings.bookAutoBwPage]
  );

  const handleAddFiles = useCallback(
    async (fileList: FileList) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setPdfImportNotice(null);
      const shouldAddBwPage = settings.displayMode === 'book' && settings.bookAutoBwPage;

      const imageFiles = files.filter((file) => file.type.startsWith('image/'));
      const pdfFiles = files.filter(
        (file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
      );

      const appendPhotos = (incoming: PhotoItem[]) => {
        if (incoming.length === 0) return;
        setPhotos((prev) => {
          const onlySamples = prev.length > 0 && prev.every((p) => p.isSample);
          return onlySamples ? incoming : [...prev, ...incoming];
        });
        setCurrentTimeSec(0);
        setIsPlaying(true);
        setExportResult(null);
        setExportError(null);
      };

      if (imageFiles.length > 0) {
        const incomingImages: PhotoItem[] = [];
        imageFiles.forEach((file) => {
          const url = URL.createObjectURL(file);
          const baseName = file.name.replace(/\.[^.]+$/, '');
          const seed = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

          incomingImages.push({
            id: `user-${seed}`,
            url,
            name: baseName,
            caption: '',
            liked: incomingImages.length % 2 === 0,
            isSample: false,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            isBlackAndWhite: false,
          });

          if (shouldAddBwPage) {
            const bwUrl = URL.createObjectURL(file);
            incomingImages.push({
              id: `user-bw-${seed}`,
              url: bwUrl,
              name: `${baseName} (B&W)`,
              caption: '',
              liked: false,
              isSample: false,
              scale: 1,
              offsetX: 0,
              offsetY: 0,
              isBlackAndWhite: true,
            });
          }
        });
        appendPhotos(incomingImages);
      }

      if (pdfFiles.length > 0) {
        let hadTruncation = false;
        let hadError = false;

        try {
          for (const pdfFile of pdfFiles) {
            setPdfImportProgress({ current: 0, total: 1, fileName: pdfFile.name });
            try {
              const result = await extractPdfPagesAsImages(pdfFile, (current, total) => {
                setPdfImportProgress({ current, total, fileName: pdfFile.name });
              });

              if (result.truncated) {
                hadTruncation = true;
              }

              const pdfItems: PhotoItem[] = [];
              const batchSeed = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

              result.pages.forEach((page, idx) => {
                pdfItems.push({
                  id: `user-pdf-${batchSeed}-${page.pageNumber}`,
                  url: page.url,
                  name: page.name,
                  caption: '',
                  liked: idx % 2 === 0,
                  isSample: false,
                  scale: 1,
                  offsetX: 0,
                  offsetY: 0,
                  isBlackAndWhite: false,
                });

                // For single-page PDFs in Book mode with Auto B&W enabled, append its paired B&W page
                if (result.pages.length === 1 && shouldAddBwPage) {
                  const bwUrl = URL.createObjectURL(page.blob);
                  pdfItems.push({
                    id: `user-pdf-bw-${batchSeed}-${page.pageNumber}`,
                    url: bwUrl,
                    name: `${page.name} (B&W)`,
                    caption: '',
                    liked: false,
                    isSample: false,
                    scale: 1,
                    offsetX: 0,
                    offsetY: 0,
                    isBlackAndWhite: true,
                  });
                }
              });

              appendPhotos(pdfItems);
            } catch {
              hadError = true;
            }
          }
        } finally {
          setPdfImportProgress(null);
        }

        if (hadError) {
          setPdfImportNotice({ type: 'error', text: t.pdfImportError });
        } else if (hadTruncation) {
          setPdfImportNotice({ type: 'info', text: t.pdfTruncatedNotice });
        }
      }
    },
    [settings.displayMode, settings.bookAutoBwPage, t.pdfImportError, t.pdfTruncatedNotice]
  );

  const handleMovePhoto = useCallback((index: number, direction: -1 | 1) => {
    setPhotos((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }, []);

  const handleRemovePhoto = useCallback((id: string) => {
    setPhotos((prev) => {
      const removed = prev.find((p) => p.id === id);
      const remaining = prev.filter((p) => p.id !== id);
      if (
        removed &&
        !removed.isSample &&
        removed.url.startsWith('blob:') &&
        !remaining.some((p) => p.url === removed.url)
      ) {
        URL.revokeObjectURL(removed.url);
      }
      return remaining;
    });
    setCurrentTimeSec(0);
  }, []);

  const handleUpdateCaption = useCallback((id: string, caption: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, caption } : p)));
  }, []);

  const handleToggleLike = useCallback((id: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, liked: !p.liked } : p)));
  }, []);

  const handleToggleBlackAndWhite = useCallback((id: string) => {
    setPhotos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, isBlackAndWhite: !p.isBlackAndWhite } : p))
    );
  }, []);

  const handleUpdatePhotoTransform = useCallback(
    (id: string, patch: Partial<Pick<PhotoItem, 'scale' | 'offsetX' | 'offsetY'>>) => {
      setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    []
  );

  const handleApplyPhotoTransformToAll = useCallback(
    (scale: number, offsetX: number, offsetY: number) => {
      setPhotos((prev) => prev.map((p) => ({ ...p, scale, offsetX, offsetY })));
    },
    []
  );

  const handleUploadCustomDesk = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    setSettings((prev) => ({
      ...prev,
      customDeskUrl: url,
      deskId: 'custom',
    }));
  }, []);

  const handleRemoveCustomDesk = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      customDeskUrl: null,
      deskId: prev.deskId === 'custom' ? 'oak' : prev.deskId,
    }));
  }, []);

  const handleActivateCanvasMode = useCallback((mode: CanvasInteractMode) => {
    setInteractMode(mode);
    if (mode === 'drag-photo') {
      setIsPlaying(false);
    }
  }, []);

  const handleClearAll = useCallback(() => {
    setPhotos((prev) => {
      prev.forEach((p) => {
        if (!p.isSample && p.url.startsWith('blob:')) {
          URL.revokeObjectURL(p.url);
        }
      });
      return [];
    });
    setCurrentTimeSec(0);
    setExportResult(null);
    setPdfImportNotice(null);
  }, []);

  const handleResetDemo = useCallback(() => {
    setPhotos((prev) => {
      prev.forEach((p) => {
        if (!p.isSample && p.url.startsWith('blob:')) {
          URL.revokeObjectURL(p.url);
        }
      });
      return SAMPLE_PHOTOS;
    });
    setSettings((prev) => ({
      ...DEFAULT_SETTINGS,
      titleText: lang === 'my' ? 'အမှတ်တရလေးများ' : 'Our Sweet Moments',
      aspectRatio: prev.aspectRatio,
    }));
    setCurrentTimeSec(0);
    setIsPlaying(true);
    setInteractMode('play');
    setExportResult(null);
    setExportError(null);
    setPdfImportNotice(null);
  }, [lang]);

  const handleLanguageSwitch = useCallback((nextLang: Language) => {
    setLang(nextLang);
    setSettings((prev) => {
      if (prev.titleText === 'အမှတ်တရလေးများ' && nextLang === 'en') {
        return { ...prev, titleText: 'Our Sweet Moments' };
      }
      if (prev.titleText === 'Our Sweet Moments' && nextLang === 'my') {
        return { ...prev, titleText: 'အမှတ်တရလေးများ' };
      }
      return prev;
    });
  }, []);

  const handleStartExport = useCallback(async () => {
    if (photos.length === 0 || isExporting) return;

    document.getElementById('export')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    const controller = new AbortController();
    exportAbortRef.current = controller;

    setIsExporting(true);
    setExportProgress(0);
    setExportError(null);
    setExportResult(null);

    try {
      const result = await exportShortVideo(
        photos,
        settings,
        mediaRef.current,
        (ratio) => setExportProgress(ratio),
        controller.signal
      );
      setExportResult(result);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setExportError(t.exportError);
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  }, [photos, isExporting, settings, t.exportError]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  const activeHandLabel =
    HAND_PRESETS.find((h) => h.id === settings.handType)?.[lang === 'my' ? 'nameMy' : 'nameEn'] ??
    '';

  // Load persistent Audio Room clips from IndexedDB on startup
  useEffect(() => {
    let active = true;
    void listSavedAudioClips().then((clips) => {
      if (!active) {
        clips.forEach((c) => {
          if (c.url.startsWith('blob:')) URL.revokeObjectURL(c.url);
        });
        return;
      }
      setSavedAudioClips(clips);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectPage = useCallback((page: AppPage) => {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleUploadCustomVoiceoverVideo = useCallback((video: ExportResult) => {
    setExportResult(video);
  }, []);

  const handleChangeVoiceAudio = useCallback((next: ActiveVoiceAsset | null) => {
    setActiveVoiceAsset((prev) => {
      if (prev && prev.url.startsWith('blob:') && prev.url !== next?.url) {
        URL.revokeObjectURL(prev.url);
      }
      return next;
    });
  }, []);

  const handleSaveToAudioRoom = useCallback(async (input: SaveAudioClipInput) => {
    const saved = await saveAudioClipToRoom(input);
    setSavedAudioClips((prev) => [saved, ...prev]);
    return saved;
  }, []);

  const handleUploadClipToRoom = useCallback(async (input: SaveAudioClipInput) => {
    const saved = await saveAudioClipToRoom(input);
    setSavedAudioClips((prev) => [saved, ...prev]);
  }, []);

  const handleRenameAudioClip = useCallback(async (id: string, title: string) => {
    await renameAudioClipInRoom(id, title);
    setSavedAudioClips((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    setActiveVoiceAsset((prev) =>
      prev && prev.savedClipId === id ? { ...prev, title } : prev
    );
  }, []);

  const handleDeleteAudioClip = useCallback(async (id: string) => {
    await deleteAudioClipFromRoom(id);
    setSavedAudioClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target && target.url.startsWith('blob:')) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter((c) => c.id !== id);
    });
    setActiveVoiceAsset((prev) =>
      prev && prev.savedClipId === id ? { ...prev, savedClipId: null } : prev
    );
  }, []);

  const handleUseSavedClipInVoiceover = useCallback(
    (clip: SavedAudioClip) => {
      const freshUrl = URL.createObjectURL(clip.blob);
      handleChangeVoiceAudio({
        url: freshUrl,
        blob: clip.blob,
        durationSec: clip.durationSec,
        label: clip.voiceLabel,
        extension: clip.extension,
        mimeType: clip.mimeType,
        scriptText: clip.scriptText,
        voiceId: clip.voiceId,
        voiceLanguage: clip.voiceLanguage,
        voiceGender: clip.voiceGender,
        tone: clip.tone,
        title: clip.title,
        savedClipId: clip.id,
      });
      setLoadedFromRoomNotice(t.arLoadedNotice);
      setActivePage('voiceover');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [handleChangeVoiceAudio, t.arLoadedNotice]
  );

  const handleAddMakerClips = useCallback((incoming: VideoMakerClip[]) => {
    setMakerClips((prev) => [...prev, ...incoming]);
  }, []);

  const handleUpdateMakerClip = useCallback((id: string, patch: Partial<VideoMakerClip>) => {
    setMakerClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const handleMoveMakerClip = useCallback((index: number, direction: -1 | 1) => {
    setMakerClips((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }, []);

  const handleDuplicateMakerClip = useCallback((index: number) => {
    setMakerClips((prev) => {
      const orig = prev[index];
      if (!orig) return prev;
      const copy: VideoMakerClip = {
        ...orig,
        id: `vm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        url: URL.createObjectURL(orig.blob),
        name: `${orig.name} (Copy)`,
      };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  }, []);

  const handleRemoveMakerClip = useCallback((id: string) => {
    setMakerClips((prev) => {
      const removed = prev.find((c) => c.id === id);
      if (removed && removed.url.startsWith('blob:')) {
        URL.revokeObjectURL(removed.url);
      }
      return prev.filter((c) => c.id !== id);
    });
  }, []);

  const handleClearMakerClips = useCallback(() => {
    setMakerClips((prev) => {
      prev.forEach((c) => {
        if (c.url.startsWith('blob:')) URL.revokeObjectURL(c.url);
      });
      return [];
    });
  }, []);

  const handleSendMergedToVoiceover = useCallback((merged: ExportResult) => {
    // Create a dedicated ObjectURL owned by App's exportResult so unmounting VideoMakerPage cannot revoke it
    const handedOff: ExportResult = {
      ...merged,
      url: URL.createObjectURL(merged.blob),
    };
    setExportResult(handedOff);
    setActivePage('voiceover');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div id="studio" className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111111]">
      <TopBar
        lang={lang}
        activePage={activePage}
        isExporting={isExporting}
        canExport={photos.length > 0}
        hasExportedVideo={Boolean(exportResult)}
        savedAudioCount={savedAudioClips.length}
        makerClipCount={makerClips.length}
        onSelectPage={handleSelectPage}
        onExportClick={() => void handleStartExport()}
      />

      {activePage === 'video-maker' ? (
        <VideoMakerPage
          lang={lang}
          clips={makerClips}
          studioExportedVideo={exportResult}
          onAddClips={handleAddMakerClips}
          onUpdateClip={handleUpdateMakerClip}
          onMoveClip={handleMoveMakerClip}
          onDuplicateClip={handleDuplicateMakerClip}
          onRemoveClip={handleRemoveMakerClip}
          onClearClips={handleClearMakerClips}
          onSendMergedToVoiceover={handleSendMergedToVoiceover}
          onBackToStudio={() => handleSelectPage('studio')}
          onLanguageSwitch={handleLanguageSwitch}
        />
      ) : activePage === 'audio-room' ? (
        <AudioRoomPage
          lang={lang}
          clips={savedAudioClips}
          activeVoiceClipId={activeVoiceAsset?.savedClipId ?? null}
          onUseClipInVoiceover={handleUseSavedClipInVoiceover}
          onUploadClipToRoom={handleUploadClipToRoom}
          onRenameClip={handleRenameAudioClip}
          onDeleteClip={handleDeleteAudioClip}
          onGoToVoiceover={() => handleSelectPage('voiceover')}
          onLanguageSwitch={handleLanguageSwitch}
        />
      ) : activePage === 'voiceover' ? (
        <VoiceoverStudioPage
          lang={lang}
          sourceVideo={exportResult}
          voiceAudio={activeVoiceAsset}
          savedAudioCount={savedAudioClips.length}
          loadedFromRoomNotice={loadedFromRoomNotice}
          studioTitle={settings.titleText}
          studioPhotos={photos}
          studioDurationSec={totalDuration}
          isRenderingStudioVideo={isExporting}
          studioExportProgress={exportProgress}
          onChangeVoiceAudio={handleChangeVoiceAudio}
          onSaveToAudioRoom={handleSaveToAudioRoom}
          onOpenAudioRoom={() => handleSelectPage('audio-room')}
          onDismissRoomNotice={() => setLoadedFromRoomNotice(null)}
          onBackToStudio={() => handleSelectPage('studio')}
          onRenderStudioVideo={() => void handleStartExport()}
          onUploadCustomVideo={handleUploadCustomVoiceoverVideo}
          onLanguageSwitch={handleLanguageSwitch}
        />
      ) : (
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 lg:px-8 py-8 space-y-7">
          {/* Compact Studio Header Strip */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-zinc-200">
            <div className="space-y-2 max-w-2xl">
              <h1
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]"
                style={{ textWrap: 'balance' }}
              >
                {t.heroTitle}
              </h1>
              <p className="text-sm sm:text-[15px] text-zinc-600 leading-relaxed">
                {t.heroSubtitle}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-zinc-500 font-mono tabular-nums">
                <span>
                  {photos.length} {t.photosUnit}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {totalDuration.toFixed(1)} {t.secondsUnit}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeHandLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.aspectRatio}</span>
                <span aria-hidden="true">·</span>
                <span>30 fps</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-start md:self-end">
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:text-[#111111] bg-white border border-zinc-200 hover:border-zinc-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.resetDemo}</span>
              </button>

              <div
                role="group"
                aria-label="Language switch"
                className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch('my')}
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
                  onClick={() => handleLanguageSwitch('en')}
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

          {/* 2-Column Editorial Studio Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 7 Columns: Photo Queue & Hand/Format Controls */}
            <div className="lg:col-span-7 space-y-6 order-2 lg:order-1">
              <PhotoQueuePanel
                lang={lang}
                photos={photos}
                activeSlideIndex={activeSlideIndex}
                pdfImportProgress={pdfImportProgress}
                pdfImportNotice={pdfImportNotice}
                onAddFiles={handleAddFiles}
                onSelectSlide={(idx) => {
                  setCurrentTimeSec(idx * settings.secondsPerPhoto + 0.05);
                }}
                onMovePhoto={handleMovePhoto}
                onRemovePhoto={handleRemovePhoto}
                onUpdateCaption={handleUpdateCaption}
                onToggleLike={handleToggleLike}
                onToggleBlackAndWhite={handleToggleBlackAndWhite}
                onClearAll={handleClearAll}
              />

              <StyleControlsPanel
                lang={lang}
                photos={photos}
                activeSlideIndex={activeSlideIndex}
                settings={settings}
                handPreviews={handPreviews}
                interactMode={interactMode}
                onChange={handleSettingChange}
                onSelectSlide={(idx) => {
                  setCurrentTimeSec(idx * settings.secondsPerPhoto + 0.05);
                }}
                onUpdatePhotoTransform={handleUpdatePhotoTransform}
                onApplyPhotoTransformToAll={handleApplyPhotoTransformToAll}
                onUploadCustomDesk={handleUploadCustomDesk}
                onRemoveCustomDesk={handleRemoveCustomDesk}
                onActivateCanvasMode={handleActivateCanvasMode}
              />
            </div>

            {/* Right 5 Columns: Sticky Live Animated Preview & Export Studio */}
            <div className="lg:col-span-5 order-1 lg:order-2">
              <PreviewStage
                lang={lang}
                photos={photos}
                activeSlideIndex={activeSlideIndex}
                settings={settings}
                media={mediaRef.current}
                mediaVersion={mediaVersion}
                isPlaying={isPlaying}
                currentTimeSec={currentTimeSec}
                liveSoundEnabled={liveSoundEnabled}
                interactMode={interactMode}
                isExporting={isExporting}
                exportProgress={exportProgress}
                exportResult={exportResult}
                exportError={exportError}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                onPause={() => setIsPlaying(false)}
                onRestart={() => {
                  setCurrentTimeSec(0);
                  setIsPlaying(true);
                }}
                onSeek={(sec) => {
                  setCurrentTimeSec(sec);
                }}
                onToggleLiveSound={() => setLiveSoundEnabled((s) => !s)}
                onChangeInteractMode={handleActivateCanvasMode}
                onUpdatePhotoTransform={handleUpdatePhotoTransform}
                onChangeSetting={handleSettingChange}
                onStartExport={() => void handleStartExport()}
                onCancelExport={handleCancelExport}
                onOpenVoiceover={() => handleSelectPage('voiceover')}
              />
            </div>
          </div>
        </main>
      )}

      <footer className="border-t border-zinc-200 bg-white mt-12">
        <div className="max-w-[1360px] mx-auto px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
          <span>MomoReel · Hand-Only Animated Photo &amp; Movie Recap Video Studio</span>
          <span>Browser-rendered video &amp; studio voiceover mixing</span>
        </div>
      </footer>
    </div>
  );
}
