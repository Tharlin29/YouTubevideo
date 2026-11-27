import {
  CANVAS_DIMENSIONS,
  type ExportResult,
  type PhotoFit,
  type VideoMakerAspect,
  type VideoMakerClip,
  type VideoTransitionStyle,
} from '../types';

export interface VideoMergeOptions {
  aspect: VideoMakerAspect;
  fit: PhotoFit;
  transition: VideoTransitionStyle;
}

export interface VideoMergeProgress {
  ratio: number;
  activeClipIndex: number;
  totalClips: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function setPreservesPitch(media: HTMLMediaElement, preserve: boolean) {
  const m = media as HTMLMediaElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  if ('preservesPitch' in m) m.preservesPitch = preserve;
  if ('mozPreservesPitch' in m) m.mozPreservesPitch = preserve;
  if ('webkitPreservesPitch' in m) m.webkitPreservesPitch = preserve;
}

function chooseSupportedVideoMimeType(): { mimeType: string; extension: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', extension: 'webm' };
  }
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

export function getClipEffectiveDuration(clip: VideoMakerClip): number {
  const span = Math.max(0.2, clip.trimEndSec - clip.trimStartSec);
  return span / clamp(clip.speed, 0.5, 2.0);
}

export function getTotalSequenceDuration(clips: VideoMakerClip[]): number {
  return clips.reduce((sum, clip) => sum + getClipEffectiveDuration(clip), 0);
}

export function resolveOutputDimensions(
  clips: VideoMakerClip[],
  aspect: VideoMakerAspect
): { width: number; height: number } {
  if (aspect !== 'auto') {
    return CANVAS_DIMENSIONS[aspect];
  }
  const first = clips[0];
  if (!first || first.width <= 0 || first.height <= 0) {
    return CANVAS_DIMENSIONS['9:16'];
  }
  const ratio = first.width / first.height;
  if (ratio > 1.2) {
    return CANVAS_DIMENSIONS['16:9'];
  }
  if (ratio < 0.85) {
    return CANVAS_DIMENSIONS['9:16'];
  }
  return CANVAS_DIMENSIONS['1:1'];
}

/**
 * Inspects an uploaded video file (or exported studio Blob), extracts exact duration,
 * native resolution, and captures a crisp JPEG poster thumbnail.
 */
export async function inspectVideoClip(
  blob: Blob,
  name: string,
  knownDurationSec?: number
): Promise<VideoMakerClip> {
  const url = URL.createObjectURL(blob);

  const meta = await new Promise<{
    durationSec: number;
    width: number;
    height: number;
    thumbnailUrl: string;
  }>((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let settled = false;
    const captureThumbAndFinish = (durationSec: number) => {
      if (settled) return;
      settled = true;

      const vw = video.videoWidth || 720;
      const vh = video.videoHeight || 1280;
      let thumbnailUrl = '';
      try {
        const thumbCanvas = document.createElement('canvas');
        const scale = Math.min(1, 240 / Math.max(vw, vh));
        thumbCanvas.width = Math.max(1, Math.round(vw * scale));
        thumbCanvas.height = Math.max(1, Math.round(vh * scale));
        const tctx = thumbCanvas.getContext('2d');
        if (tctx) {
          tctx.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);
          thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);
        }
      } catch {
        thumbnailUrl = '';
      }

      const safeDur =
        Number.isFinite(durationSec) && durationSec > 0.1
          ? durationSec
          : knownDurationSec && knownDurationSec > 0.1
            ? knownDurationSec
            : 5;

      video.src = '';
      resolve({
        durationSec: Math.round(safeDur * 10) / 10,
        width: vw,
        height: vh,
        thumbnailUrl,
      });
    };

    let probingInfinity = false;

    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.min(0.15, Math.max(0, video.duration * 0.1));
      } else {
        probingInfinity = true;
        video.currentTime = 1e6;
      }
    };

    video.onseeked = () => {
      if (probingInfinity) {
        probingInfinity = false;
        const resolvedDur =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : knownDurationSec || 5;
        // Seek back near start to grab a clean first-frame thumbnail
        video.onseeked = () => captureThumbAndFinish(resolvedDur);
        video.currentTime = Math.min(0.15, resolvedDur * 0.05);
        return;
      }
      captureThumbAndFinish(video.duration);
    };

    video.onloadeddata = () => {
      // Fallback if seeking doesn't fire on short clips
      setTimeout(() => {
        if (!settled && Number.isFinite(video.duration) && video.duration > 0) {
          captureThumbAndFinish(video.duration);
        }
      }, 450);
    };

    video.onerror = () => captureThumbAndFinish(knownDurationSec || 5);
    setTimeout(
      () => captureThumbAndFinish(Number.isFinite(video.duration) ? video.duration : knownDurationSec || 5),
      4500
    );

    video.src = url;
  });

  const cleanName = name.replace(/\.[^.]+$/, '') || 'Video Clip';

  return {
    id: `vm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: cleanName,
    url,
    blob,
    thumbnailUrl: meta.thumbnailUrl,
    durationSec: meta.durationSec,
    width: meta.width,
    height: meta.height,
    sizeBytes: blob.size,
    trimStartSec: 0,
    trimEndSec: meta.durationSec,
    speed: 1.0,
    muted: false,
    volume: 1.0,
  };
}

function drawVideoFrameFitted(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvasW: number,
  canvasH: number,
  fit: PhotoFit
) {
  const vw = video.videoWidth || canvasW;
  const vh = video.videoHeight || canvasH;
  const scaleCover = Math.max(canvasW / vw, canvasH / vh);
  const scaleContain = Math.min(canvasW / vw, canvasH / vh);

  if (fit === 'cover') {
    const dw = vw * scaleCover;
    const dh = vh * scaleCover;
    const dx = (canvasW - dw) / 2;
    const dy = (canvasH - dh) / 2;
    ctx.drawImage(video, dx, dy, dw, dh);
  } else {
    // Draw dimmed blurred backdrop so non-matching aspect ratios look cinematic rather than stark black
    ctx.save();
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.filter = 'blur(24px) brightness(0.45)';
    const bw = vw * scaleCover * 1.08;
    const bh = vh * scaleCover * 1.08;
    ctx.drawImage(video, (canvasW - bw) / 2, (canvasH - bh) / 2, bw, bh);
    ctx.restore();

    const dw = vw * scaleContain;
    const dh = vh * scaleContain;
    const dx = (canvasW - dw) / 2;
    const dy = (canvasH - dh) / 2;
    ctx.drawImage(video, dx, dy, dw, dh);
  }
}

/**
 * Joins multiple short video clips sequentially into a single continuous long video file
 * using Canvas + Web Audio API + MediaRecorder, supporting trim, speed, mute, fit, and transitions.
 */
export async function mergeVideoClips(
  clips: VideoMakerClip[],
  options: VideoMergeOptions,
  onProgress: (progress: VideoMergeProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  if (clips.length === 0) {
    throw new Error('No video clips to merge.');
  }

  const { width, height } = resolveOutputDimensions(clips, options.aspect);
  const totalDurationSec = Math.max(0.5, getTotalSequenceDuration(clips));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video merging canvas.');
  }

  // Offscreen buffer holds the previous clip's final frame for smooth crossfade transitions
  const prevFrameCanvas = document.createElement('canvas');
  prevFrameCanvas.width = width;
  prevFrameCanvas.height = height;
  const prevFrameCtx = prevFrameCanvas.getContext('2d');
  let hasPrevFrame = false;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  const audioDest = audioCtx.createMediaStreamDestination();

  // Keep audio stream clock alive continuously across clip transitions
  const silentOsc = audioCtx.createOscillator();
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0.00001;
  silentOsc.connect(silentGain);
  silentGain.connect(audioDest);
  silentOsc.start();

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);

  const { mimeType, extension } = chooseSupportedVideoMimeType();
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 6_500_000,
    audioBitsPerSecond: 128_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const recordingFinished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('MediaRecorder failed while merging videos.'));
  });

  let aborted = false;
  let activeVideoEl: HTMLVideoElement | null = null;
  let rafId = 0;

  const cleanupAll = () => {
    cancelAnimationFrame(rafId);
    if (activeVideoEl) {
      try {
        activeVideoEl.pause();
        activeVideoEl.src = '';
      } catch {
        // ignore
      }
      activeVideoEl = null;
    }
    try {
      silentOsc.stop();
    } catch {
      // ignore
    }
    combinedStream.getTracks().forEach((track) => track.stop());
    void audioCtx.close().catch(() => undefined);
  };

  const onAbort = () => {
    aborted = true;
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    cleanupAll();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  // Fill clean dark initial canvas before starting recorder
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);
  recorder.start(250);

  const TRANSITION_SEC = options.transition === 'cut' ? 0 : 0.35;
  let accumulatedSec = 0;

  for (let i = 0; i < clips.length; i++) {
    if (aborted || signal?.aborted) {
      throw new DOMException('Export aborted', 'AbortError');
    }

    const clip = clips[i];
    const clipEffectiveDur = getClipEffectiveDuration(clip);
    const clipSpeed = clamp(clip.speed, 0.5, 2.0);
    const trimStart = clamp(clip.trimStartSec, 0, Math.max(0, clip.durationSec - 0.1));
    const trimEnd = clamp(clip.trimEndSec, trimStart + 0.15, clip.durationSec);

    const videoEl = document.createElement('video');
    videoEl.src = clip.url;
    videoEl.crossOrigin = 'anonymous';
    videoEl.playsInline = true;
    videoEl.preload = 'auto';
    setPreservesPitch(videoEl, true);
    videoEl.playbackRate = clipSpeed;
    activeVideoEl = videoEl;

    // Wait for video metadata + seek to trimStart
    await new Promise<void>((resolve, reject) => {
      const onError = () => reject(new Error(`Failed to load clip "${clip.name}".`));
      const onReady = () => {
        videoEl.removeEventListener('error', onError);
        if (trimStart > 0.02) {
          const onSeeked = () => resolve();
          videoEl.addEventListener('seeked', onSeeked, { once: true });
          videoEl.currentTime = trimStart;
        } else {
          resolve();
        }
      };
      videoEl.addEventListener('error', onError, { once: true });
      if (videoEl.readyState >= 2) {
        onReady();
      } else {
        videoEl.addEventListener('loadeddata', onReady, { once: true });
        videoEl.load();
      }
    });

    if (aborted || signal?.aborted) {
      throw new DOMException('Export aborted', 'AbortError');
    }

    // Route clip audio through Web Audio gain node into MediaRecorder destination
    let clipSource: MediaElementAudioSourceNode | null = null;
    const clipGain = audioCtx.createGain();
    clipGain.gain.value = clip.muted ? 0 : clamp(clip.volume, 0, 1.2);
    try {
      clipSource = audioCtx.createMediaElementSource(videoEl);
      clipSource.connect(clipGain);
      clipGain.connect(audioDest);
    } catch {
      videoEl.muted = true;
    }

    setPreservesPitch(videoEl, true);
    videoEl.playbackRate = clipSpeed;
    await videoEl.play();

    const clipStartWall = performance.now();

    await new Promise<void>((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        resolve();
      };

      videoEl.addEventListener('ended', done, { once: true });

      const renderLoop = () => {
        if (aborted || finished) {
          done();
          return;
        }

        const wallElapsedSec = (performance.now() - clipStartWall) / 1000;
        const videoElapsedSec = Math.max(0, (videoEl.currentTime - trimStart) / clipSpeed);
        const clipElapsedSec = Math.max(wallElapsedSec * 0.95, videoElapsedSec);

        // Draw clip frame with optional transition
        ctx.save();
        if (options.transition === 'crossfade' && hasPrevFrame && clipElapsedSec < TRANSITION_SEC) {
          const alpha = clamp(clipElapsedSec / TRANSITION_SEC, 0, 1);
          ctx.drawImage(prevFrameCanvas, 0, 0, width, height);
          ctx.globalAlpha = alpha;
          drawVideoFrameFitted(ctx, videoEl, width, height, options.fit);
        } else if (options.transition === 'fade-black') {
          drawVideoFrameFitted(ctx, videoEl, width, height, options.fit);
          let darkness = 0;
          if (i > 0 && clipElapsedSec < TRANSITION_SEC) {
            darkness = 1 - clamp(clipElapsedSec / TRANSITION_SEC, 0, 1);
          } else if (
            i < clips.length - 1 &&
            clipEffectiveDur - clipElapsedSec < TRANSITION_SEC
          ) {
            darkness = 1 - clamp((clipEffectiveDur - clipElapsedSec) / TRANSITION_SEC, 0, 1);
          }
          if (darkness > 0.01) {
            ctx.fillStyle = `rgba(9, 9, 11, ${darkness.toFixed(3)})`;
            ctx.fillRect(0, 0, width, height);
          }
        } else {
          drawVideoFrameFitted(ctx, videoEl, width, height, options.fit);
        }
        ctx.restore();

        const overallSec = accumulatedSec + Math.min(clipElapsedSec, clipEffectiveDur);
        onProgress({
          ratio: Math.min(0.99, overallSec / totalDurationSec),
          activeClipIndex: i,
          totalClips: clips.length,
        });

        if (
          videoEl.ended ||
          videoEl.currentTime >= trimEnd - 0.02 ||
          wallElapsedSec >= clipEffectiveDur + 0.18
        ) {
          done();
          return;
        }

        rafId = requestAnimationFrame(renderLoop);
      };

      rafId = requestAnimationFrame(renderLoop);
    });

    // Snapshot ending frame for next clip's crossfade
    if (prevFrameCtx && !aborted) {
      prevFrameCtx.clearRect(0, 0, width, height);
      prevFrameCtx.drawImage(canvas, 0, 0, width, height);
      hasPrevFrame = true;
    }

    // Release clip element & audio nodes cleanly before next clip
    videoEl.pause();
    try {
      clipSource?.disconnect();
      clipGain.disconnect();
    } catch {
      // ignore
    }
    videoEl.src = '';
    activeVideoEl = null;

    accumulatedSec += clipEffectiveDur;
  }

  if (aborted) {
    throw new DOMException('Export aborted', 'AbortError');
  }

  // Brief tail pause so final encoded frame flushes cleanly
  await new Promise((r) => setTimeout(r, 120));

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }

  const blob = await recordingFinished;
  cleanupAll();
  onProgress({ ratio: 1, activeClipIndex: clips.length - 1, totalClips: clips.length });

  return {
    url: URL.createObjectURL(blob),
    blob,
    mimeType,
    extension,
    sizeBytes: blob.size,
    durationSec: totalDurationSec,
  };
}
