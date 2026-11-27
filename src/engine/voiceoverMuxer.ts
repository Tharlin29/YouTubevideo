import type { ExportResult } from '../types';

export interface VoiceoverMixOptions {
  videoUrl: string;
  voiceUrl: string;
  /** Target video duration in seconds */
  videoDurationSec: number;
  /** Delay before voiceover starts (seconds >= 0) */
  startOffsetSec: number;
  /** Pitch-preserving voiceover speed multiplier (0.65 - 1.75) */
  playbackRate: number;
  /** Voiceover gain (0 - 1.5) */
  voiceVolume: number;
  /** Original video track audio gain (0 - 1.0) */
  videoVolume: number;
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

/**
 * Decodes a base64 WAV string returned from /api/voiceover/tts into a Blob + ObjectURL.
 */
export function base64ToAudioBlob(base64: string, mimeType = 'audio/wav'): {
  blob: Blob;
  url: string;
} {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  return { blob, url };
}

/**
 * Measures exact duration of a local audio or video Blob/ObjectURL via HTMLMediaElement metadata.
 */
export function probeMediaDuration(
  url: string,
  kind: 'audio' | 'video'
): Promise<{ durationSec: number; width?: number; height?: number }> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    el.preload = 'metadata';
    el.muted = true;

    let settled = false;
    const finish = (durationSec: number) => {
      if (settled) return;
      settled = true;
      const safe = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
      if (kind === 'video') {
        const v = el as HTMLVideoElement;
        resolve({ durationSec: safe, width: v.videoWidth, height: v.videoHeight });
      } else {
        resolve({ durationSec: safe });
      }
      el.src = '';
    };

    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        finish(el.duration);
      } else {
        // WebM recordings from MediaRecorder sometimes report Infinity until seeked
        el.currentTime = 1e6;
      }
    };

    el.ontimeupdate = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        finish(el.duration);
      }
    };

    el.onerror = () => finish(0);
    setTimeout(() => finish(Number.isFinite(el.duration) ? el.duration : 0), 4000);
    el.src = url;
  });
}

/**
 * Merges an exported video with a pitch-preserved, duration-synced Movie Recap voiceover
 * into a single downloadable video file via Canvas + Web Audio API + MediaRecorder.
 */
export async function mergeVideoWithVoiceover(
  options: VoiceoverMixOptions,
  onProgress: (ratio: number) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const videoEl = document.createElement('video');
  videoEl.src = options.videoUrl;
  videoEl.crossOrigin = 'anonymous';
  videoEl.playsInline = true;
  videoEl.preload = 'auto';

  const voiceEl = document.createElement('audio');
  voiceEl.src = options.voiceUrl;
  voiceEl.crossOrigin = 'anonymous';
  voiceEl.preload = 'auto';
  setPreservesPitch(voiceEl, true);
  voiceEl.playbackRate = Math.max(0.5, Math.min(2.0, options.playbackRate));

  const waitLoaded = (el: HTMLMediaElement) =>
    new Promise<void>((resolve, reject) => {
      if (el.readyState >= 2) {
        resolve();
        return;
      }
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Failed to load media for merging.'));
      };
      const cleanup = () => {
        el.removeEventListener('loadeddata', onReady);
        el.removeEventListener('canplay', onReady);
        el.removeEventListener('error', onError);
      };
      el.addEventListener('loadeddata', onReady);
      el.addEventListener('canplay', onReady);
      el.addEventListener('error', onError);
      el.load();
    });

  await Promise.all([waitLoaded(videoEl), waitLoaded(voiceEl)]);

  if (signal?.aborted) {
    throw new DOMException('Export aborted', 'AbortError');
  }

  const width = videoEl.videoWidth || 720;
  const height = videoEl.videoHeight || 1280;
  const durationSec = Math.max(
    1,
    options.videoDurationSec ||
      (Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 10)
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video mixing canvas.');
  }

  // Build Web Audio graph so both pitch-preserved voiceover and ducked original video audio mix cleanly
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const audioDest = audioCtx.createMediaStreamDestination();

  // Keep subtle silent oscillator so MediaRecorder audio track is active from frame 0 even if startOffset > 0
  const silentOsc = audioCtx.createOscillator();
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0.00001;
  silentOsc.connect(silentGain);
  silentGain.connect(audioDest);
  silentOsc.start();

  // Route voiceover element (with preservesPitch = true) into MediaRecorder destination
  const voiceSource = audioCtx.createMediaElementSource(voiceEl);
  const voiceGain = audioCtx.createGain();
  voiceGain.gain.value = Math.max(0, Math.min(1.8, options.voiceVolume));
  voiceSource.connect(voiceGain);
  voiceGain.connect(audioDest);

  // Route original video audio track into MediaRecorder destination (if videoVolume > 0)
  const videoGain = audioCtx.createGain();
  videoGain.gain.value = Math.max(0, Math.min(1.2, options.videoVolume));
  try {
    const videoSource = audioCtx.createMediaElementSource(videoEl);
    videoSource.connect(videoGain);
    videoGain.connect(audioDest);
  } catch {
    // Video has no audio track or cannot be routed; ignore cleanly
    videoEl.muted = true;
  }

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
    recorder.onerror = () => reject(new Error('MediaRecorder failed during voiceover merge.'));
  });

  let rafId = 0;
  let voiceStarted = false;
  let voiceTimeoutId: number | null = null;
  let aborted = false;

  const cleanupResources = () => {
    cancelAnimationFrame(rafId);
    if (voiceTimeoutId !== null) {
      window.clearTimeout(voiceTimeoutId);
      voiceTimeoutId = null;
    }
    try {
      videoEl.pause();
      voiceEl.pause();
    } catch {
      // ignore
    }
    try {
      silentOsc.stop();
    } catch {
      // ignore
    }
    combinedStream.getTracks().forEach((t) => t.stop());
    void audioCtx.close().catch(() => undefined);
    videoEl.src = '';
    voiceEl.src = '';
  };

  const onAbort = () => {
    aborted = true;
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    cleanupResources();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  // Reset positions to 0
  videoEl.currentTime = 0;
  voiceEl.currentTime = 0;
  setPreservesPitch(voiceEl, true);
  voiceEl.playbackRate = Math.max(0.5, Math.min(2.0, options.playbackRate));

  // Paint initial frame so stream never starts black
  ctx.drawImage(videoEl, 0, 0, width, height);

  recorder.start(250);
  const startWall = performance.now();

  await videoEl.play();

  const startDelayMs = Math.max(0, Math.round(options.startOffsetSec * 1000));
  if (startDelayMs === 0) {
    voiceStarted = true;
    void voiceEl.play().catch(() => undefined);
  } else {
    voiceTimeoutId = window.setTimeout(() => {
      if (!aborted && !voiceStarted) {
        voiceStarted = true;
        void voiceEl.play().catch(() => undefined);
      }
    }, startDelayMs);
  }

  await new Promise<void>((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      resolve();
    };

    videoEl.addEventListener('ended', done, { once: true });

    const drawLoop = () => {
      if (aborted || finished) {
        done();
        return;
      }

      ctx.drawImage(videoEl, 0, 0, width, height);

      const elapsedSec = Math.max(videoEl.currentTime, (performance.now() - startWall) / 1000);
      onProgress(Math.min(0.99, elapsedSec / durationSec));

      if (videoEl.ended || elapsedSec >= durationSec + 0.15) {
        done();
        return;
      }

      rafId = requestAnimationFrame(drawLoop);
    };

    rafId = requestAnimationFrame(drawLoop);
  });

  if (aborted) {
    throw new DOMException('Export aborted', 'AbortError');
  }

  // Hold last frame briefly so final audio tail flushes cleanly
  ctx.drawImage(videoEl, 0, 0, width, height);
  await new Promise((r) => setTimeout(r, 140));

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }

  const blob = await recordingFinished;
  cleanupResources();
  onProgress(1);

  return {
    url: URL.createObjectURL(blob),
    blob,
    mimeType,
    extension,
    sizeBytes: blob.size,
    durationSec,
  };
}
