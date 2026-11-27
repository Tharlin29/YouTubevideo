import type { DisplayMode } from '../types';

/**
 * Gentle synthesized music-box lullaby & mode-specific tactile foley engine:
 * - Tablet mode: silky fingertip glass swipe + warm heart chime
 * - Book mode: authentic crisp paper page-turn rustle
 * - Scroll mode: deep warm parchment unrolling paper-slide sound
 */

const LULLABY_NOTES = [
  523.25, // C5
  659.25, // E5
  783.99, // G5
  987.77, // B5
  880.0,  // A5
  783.99, // G5
  659.25, // E5
  587.33, // D5
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  659.25, // E5
  587.33, // D5
  523.25, // C5
  392.0,  // G4
];

const BASS_NOTES = [
  261.63, // C4
  261.63,
  220.0,  // A3
  220.0,
  174.61, // F3
  174.61,
  196.0,  // G3
  196.0,
];

function triggerMusicBoxNote(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startTime: number,
  volume = 0.075,
  duration = 1.25
): void {
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq * 2, startTime);

  const overtoneGain = ctx.createGain();
  overtoneGain.gain.setValueAtTime(0.14, startTime);
  overtoneGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 0.45);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2400, startTime);
  filter.Q.setValueAtTime(0.7, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(filter);
  overtone.connect(overtoneGain);
  overtoneGain.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(startTime);
  overtone.start(startTime);
  osc.stop(startTime + duration + 0.04);
  overtone.stop(startTime + duration + 0.04);
}

/**
 * Triggers realistic tactile foley matched to Tablet Swipe, Book Page-Turn, or Scroll Unroll.
 */
export function triggerModeActionSound(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  mode: DisplayMode
): void {
  const duration = mode === 'tablet' ? 0.28 : mode === 'book' ? 0.48 : 0.62;
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);

  // Textured filtered noise envelope shaped per material (glass / crisp book paper / thick parchment)
  let lastOut = 0;
  for (let i = 0; i < frameCount; i++) {
    const u = i / frameCount;
    const white = Math.random() * 2 - 1;
    // Slight pink-ish smoothing for paper & scroll texture
    lastOut = mode === 'tablet' ? white : lastOut * 0.65 + white * 0.35;

    let env = Math.sin(u * Math.PI);
    if (mode === 'book') {
      // Crisp double-peak paper lift + settle flutter
      env = Math.pow(Math.sin(u * Math.PI), 0.75) * (0.75 + 0.25 * Math.sin(u * Math.PI * 5));
    } else if (mode === 'scroll') {
      // Sustained silky unrolling parchment glide
      env = Math.pow(Math.sin(u * Math.PI), 0.55);
    }
    data[i] = lastOut * env;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  if (mode === 'tablet') {
    filter.frequency.setValueAtTime(540, startTime);
    filter.frequency.exponentialRampToValueAtTime(1450, startTime + duration * 0.65);
    filter.frequency.exponentialRampToValueAtTime(660, startTime + duration);
    filter.Q.setValueAtTime(1.6, startTime);
  } else if (mode === 'book') {
    filter.frequency.setValueAtTime(1150, startTime);
    filter.frequency.exponentialRampToValueAtTime(2400, startTime + duration * 0.45);
    filter.frequency.exponentialRampToValueAtTime(780, startTime + duration);
    filter.Q.setValueAtTime(0.95, startTime);
  } else {
    // Rich woody-parchment low-mid rustle
    filter.frequency.setValueAtTime(420, startTime);
    filter.frequency.exponentialRampToValueAtTime(860, startTime + duration * 0.55);
    filter.frequency.exponentialRampToValueAtTime(360, startTime + duration);
    filter.Q.setValueAtTime(1.15, startTime);
  }

  const gain = ctx.createGain();
  const peak = mode === 'tablet' ? 0.045 : mode === 'book' ? 0.085 : 0.075;
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peak, startTime + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  noise.start(startTime);
  noise.stop(startTime + duration + 0.03);
}

export function triggerHeartChime(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number
): void {
  triggerMusicBoxNote(ctx, dest, 1046.5, startTime, 0.055, 0.55);
  triggerMusicBoxNote(ctx, dest, 1318.5, startTime + 0.06, 0.048, 0.65);
}

export function scheduleExportSoundtrack(
  ctx: AudioContext,
  dest: AudioNode,
  totalDuration: number,
  secondsPerPhoto: number,
  photoCount: number,
  likedFlags: boolean[],
  enableHearts: boolean,
  displayMode: DisplayMode
): void {
  const start = ctx.currentTime + 0.05;
  const beatStep = 0.56;
  const noteCount = Math.ceil(totalDuration / beatStep);

  for (let i = 0; i < noteCount; i++) {
    const t = start + i * beatStep;
    if (t - start > totalDuration - 0.15) break;

    const fadeOutMult =
      t - start > totalDuration - 1.2
        ? Math.max(0.05, (totalDuration - (t - start)) / 1.2)
        : 1;

    const melodyFreq = LULLABY_NOTES[i % LULLABY_NOTES.length];
    triggerMusicBoxNote(ctx, dest, melodyFreq, t, 0.07 * fadeOutMult, 1.35);

    if (i % 2 === 0) {
      const bassFreq = BASS_NOTES[(i / 2) % BASS_NOTES.length];
      triggerMusicBoxNote(ctx, dest, bassFreq, t, 0.04 * fadeOutMult, 1.8);
    }
  }

  for (let idx = 0; idx < photoCount; idx++) {
    const slideStart = idx * secondsPerPhoto;

    if (displayMode === 'tablet' && enableHearts && likedFlags[idx]) {
      const tapTime = start + slideStart + secondsPerPhoto * 0.34;
      if (tapTime - start < totalDuration - 0.2) {
        triggerHeartChime(ctx, dest, tapTime);
      }
    }

    if (idx < photoCount - 1) {
      const actionStartRatio = displayMode === 'tablet' ? 0.72 : 0.65;
      const actionTime = start + slideStart + secondsPerPhoto * actionStartRatio;
      if (actionTime - start < totalDuration - 0.1) {
        triggerModeActionSound(ctx, dest, actionTime, displayMode);
      }
    }
  }
}

export class LivePreviewAudio {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;
  private step = 0;
  private isPlaying = false;

  public start(): void {
    if (this.isPlaying) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.isPlaying = true;
    this.playNextBeat();
    this.timerId = window.setInterval(() => {
      if (this.isPlaying) {
        this.playNextBeat();
      }
    }, 560);
  }

  private playNextBeat(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + 0.02;
    const freq = LULLABY_NOTES[this.step % LULLABY_NOTES.length];
    triggerMusicBoxNote(this.ctx, this.ctx.destination, freq, now, 0.052, 1.25);

    if (this.step % 2 === 0) {
      const bass = BASS_NOTES[(this.step / 2) % BASS_NOTES.length];
      triggerMusicBoxNote(this.ctx, this.ctx.destination, bass, now, 0.03, 1.7);
    }
    this.step += 1;
  }

  public playAction(mode: DisplayMode): void {
    if (!this.isPlaying || !this.ctx || this.ctx.state !== 'running') return;
    triggerModeActionSound(this.ctx, this.ctx.destination, this.ctx.currentTime + 0.01, mode);
  }

  public playHeart(): void {
    if (!this.isPlaying || !this.ctx || this.ctx.state !== 'running') return;
    triggerHeartChime(this.ctx, this.ctx.destination, this.ctx.currentTime + 0.01);
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
