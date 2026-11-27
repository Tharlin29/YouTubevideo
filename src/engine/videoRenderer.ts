import {
  CANVAS_DIMENSIONS,
  DESK_PRESETS,
  HAND_PRESETS,
  type DeskPreset,
  type ExportResult,
  type PhotoItem,
  type VideoSettings,
} from '../types';
import { scheduleExportSoundtrack } from './audioEngine';
import type { ProcessedHandAsset } from './handProcessor';
import { drawHeartReaction, drawRealHand, drawTouchRipple } from './handRenderer';

export interface LoadedMedia {
  desks: Record<string, HTMLImageElement | null>;
  hands: Record<string, ProcessedHandAsset | null>;
  photos: Record<string, HTMLImageElement | null>;
}

export interface FrameEvents {
  slideIndex: number;
  isActionActive: boolean;
  isHeartTap: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Flash & Hogan minimum-jerk trajectory: the exact bell-shaped velocity curve
 * observed in real human arm reaching, swiping, and page-turning movements.
 */
function minJerk(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u * (10 + u * (-15 + 6 * u));
}

/**
 * Subtle non-repeating neuromuscular micro-sway so a living hand never looks frozen.
 */
function humanMicroDrift(t: number): { dx: number; dy: number; dAngle: number } {
  return {
    dx: Math.sin(t * 1.37) * 3.1 + Math.sin(t * 2.91 + 0.8) * 1.1,
    dy: Math.cos(t * 1.13) * 2.6 + Math.cos(t * 2.47 + 1.4) * 0.9,
    dAngle: Math.sin(t * 0.92 + 0.4) * 0.011,
  };
}

/**
 * Biomechanical elbow-pivot wrist angle for straight-vertical full-arm assets:
 * aims the forearm directly back toward the natural off-screen right elbow
 * so the full arm pivots organically across 9:16, 1:1, and 16:9 canvases.
 */
function computeBiomechanicalAngle(
  tipX: number,
  tipY: number,
  W: number,
  H: number,
  extraTilt = 0
): number {
  const elbowX = W * 0.98;
  const elbowY = H * 1.38;
  const dx = tipX - elbowX;
  const dy = tipY - elbowY; // negative (upward)
  const rawAngle = Math.atan2(dx, Math.max(120, -dy));
  // Clamp gently for extreme wide 16:9 left reaches while keeping wrist posture lifelike
  return clamp(rawAngle * 0.85 + extraTilt, -0.78, 0.28);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

const bwCanvasCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function getBlackAndWhiteSource(img: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  const cached = bwCanvasCache.get(img);
  if (cached) return cached;

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (iw <= 0 || ih <= 0) return img;

  // Cap processing resolution cleanly so very large 12MP photos stay instant & crisp
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(iw, ih));
  const cw = Math.max(1, Math.round(iw * scale));
  const ch = Math.max(1, Math.round(ih * scale));

  const off = document.createElement('canvas');
  off.width = cw;
  off.height = ch;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return img;

  octx.drawImage(img, 0, 0, cw, ch);
  try {
    const imageData = octx.getImageData(0, 0, cw, ch);
    const data = imageData.data;
    // Crisp photographic monochrome conversion (Rec.601 luminance + subtle contrast)
    const contrast = 1.06;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const v = clamp((lum - 128) * contrast + 128, 0, 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
    octx.putImageData(imageData, 0, 0);
    bwCanvasCache.set(img, off);
    return off;
  } catch {
    return img;
  }
}

function drawFittedPhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  fit: 'cover' | 'contain',
  kenBurnsScale = 1,
  kenBurnsPanX = 0,
  kenBurnsPanY = 0,
  photoScale = 1,
  photoOffsetX = 0,
  photoOffsetY = 0,
  isBlackAndWhite = false
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (!img || !img.complete || img.naturalWidth === 0) {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#2B2826');
    grad.addColorStop(1, '#1A1817');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    return;
  }

  const drawSrc = isBlackAndWhite ? getBlackAndWhiteSource(img) : img;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const targetRatio = w / h;
  const imgRatio = iw / ih;
  const safePhotoScale = clamp(Number.isFinite(photoScale) ? photoScale : 1, 0.4, 3.0);
  const userPanX = ((Number.isFinite(photoOffsetX) ? photoOffsetX : 0) / 100) * w * 0.65;
  const userPanY = ((Number.isFinite(photoOffsetY) ? photoOffsetY : 0) / 100) * h * 0.65;
  const totalPanX = kenBurnsPanX + userPanX;
  const totalPanY = kenBurnsPanY + userPanY;

  if (fit === 'contain') {
    ctx.save();
    ctx.filter = 'blur(20px) brightness(0.6)';
    const coverScale = Math.max(w / iw, h / ih) * 1.12;
    const bw = iw * coverScale;
    const bh = ih * coverScale;
    ctx.drawImage(drawSrc, x + (w - bw) / 2, y + (h - bh) / 2, bw, bh);
    ctx.restore();

    const containScale = Math.min(w / iw, h / ih) * kenBurnsScale * safePhotoScale;
    const dw = iw * containScale;
    const dh = ih * containScale;
    ctx.drawImage(
      drawSrc,
      x + (w - dw) / 2 + totalPanX,
      y + (h - dh) / 2 + totalPanY,
      dw,
      dh
    );
  } else {
    const coverScale = (imgRatio > targetRatio ? h / ih : w / iw) * kenBurnsScale * safePhotoScale;
    const dw = iw * coverScale;
    const dh = ih * coverScale;
    ctx.drawImage(
      drawSrc,
      x + (w - dw) / 2 + totalPanX,
      y + (h - dh) / 2 + totalPanY,
      dw,
      dh
    );
  }

  ctx.restore();
}

function drawDeskSurface(
  ctx: CanvasRenderingContext2D,
  deskImg: HTMLImageElement | null,
  desk: DeskPreset,
  W: number,
  H: number,
  timeSec: number
): void {
  if (!deskImg || !deskImg.complete || deskImg.naturalWidth === 0) {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#C7A176');
    grad.addColorStop(1, '#9E754B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    return;
  }

  // Ultra-subtle handheld overhead camera breathing
  const breathScale = 1.02 + Math.sin(timeSec * 0.65) * 0.005;
  const breathX = Math.sin(timeSec * 0.42) * 3;
  const breathY = Math.cos(timeSec * 0.51) * 2.5;

  const iw = deskImg.naturalWidth;
  const ih = deskImg.naturalHeight;
  const scale = Math.max(W / iw, H / ih) * breathScale;
  const dw = iw * scale;
  const dh = ih * scale;

  ctx.save();
  ctx.drawImage(deskImg, (W - dw) / 2 + breathX, (H - dh) / 2 + breathY, dw, dh);

  // Subtle vignette around table edges so the central Tablet/Book/Scroll pops cleanly
  const vig = ctx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    Math.min(W, H) * 0.25,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.78
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(12, 8, 5, 0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Soft sunlit dust motes
  ctx.fillStyle = desk.ambientLightColor;
  for (let i = 0; i < 8; i++) {
    const seed = i * 2.17;
    const mx = (Math.sin(seed * 2.7 + timeSec * 0.16) * 0.5 + 0.5) * W;
    const my = (Math.cos(seed * 1.9 + timeSec * 0.13) * 0.5 + 0.5) * H;
    const r = 1.4 + (i % 3) * 1.1;
    ctx.globalAlpha = 0.22 + 0.18 * Math.sin(timeSec * 1.2 + seed);
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function getTotalDuration(photoCount: number, secondsPerPhoto: number): number {
  const safeCount = Math.max(1, photoCount);
  return safeCount * secondsPerPhoto + 0.65;
}

/**
 * Renders one deterministic frame at `timeSec` for Tablet, Book, or Scroll format
 * using the selected real human hand (or 3D cartoon hand) with lifelike biomechanics.
 */
export function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  photos: PhotoItem[],
  settings: VideoSettings,
  media: LoadedMedia,
  isLoopingPreview = true,
  editGuide: 'drag-photo' | 'drag-text' | null = null
): FrameEvents {
  const customDeskFallback: DeskPreset = {
    id: 'custom',
    nameEn: 'Custom',
    nameMy: 'စိတ်ကြိုက်',
    subtitleEn: '',
    subtitleMy: '',
    imageUrl: '',
    fallbackGradient: 'linear-gradient(160deg, #C79F73 0%, #9E744C 100%)',
    ambientLightColor: 'rgba(255, 255, 255, 0.22)',
    bezelColor: '#191716',
  };
  const isCustomDesk = settings.deskId === 'custom' && Boolean(media.desks['custom']);
  const desk = isCustomDesk
    ? customDeskFallback
    : (DESK_PRESETS.find((d) => d.id === settings.deskId) ?? DESK_PRESETS[0]);
  const deskImg = isCustomDesk ? (media.desks['custom'] ?? null) : (media.desks[desk.id] ?? null);
  const handPreset = HAND_PRESETS.find((h) => h.id === settings.handType) ?? HAND_PRESETS[1];
  const handAsset = media.hands[handPreset.id] ?? null;

  ctx.clearRect(0, 0, W, H);
  drawDeskSurface(ctx, deskImg, desk, W, H, timeSec);

  if (photos.length === 0) {
    drawDeskTextOverlay(ctx, W, H, settings, editGuide === 'drag-text');
    return { slideIndex: 0, isActionActive: false, isHeartTap: false };
  }

  const dur = Math.max(0.1, Number.isFinite(settings.secondsPerPhoto) ? settings.secondsPerPhoto : 3.4);
  const totalDur = Math.max(0.1, getTotalDuration(photos.length, dur));
  const safeTime = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const tClamped = isLoopingPreview
    ? ((safeTime % totalDur) + totalDur) % totalDur
    : clamp(safeTime, 0, totalDur);

  const rawIndex = Math.floor(tClamped / dur);
  const slideIndex = clamp(rawIndex, 0, photos.length - 1);
  const slideLocalSec = Math.max(0, tClamped - slideIndex * dur);
  const slideProgress = clamp(slideLocalSec / dur, 0, 1);

  const isLastSlide = slideIndex === photos.length - 1;
  const willAdvance = photos.length > 1 && (!isLastSlide || isLoopingPreview);
  const nextIndex = clamp((slideIndex + 1) % photos.length, 0, photos.length - 1);
  const prevIndex = slideIndex > 0 ? slideIndex - 1 : -1;

  // Calibrate hand scale strictly by anatomical hand span (fingertip to wrist)
  // so fingers remain true-to-life across all 6 arm assets while the forearm extends off-screen
  const refDim = Math.min(W, H);
  const detectedHandSpan = handAsset ? Math.max(120, handAsset.wristSplitY - handAsset.tipY) : 290;
  const targetHandPx = refDim * 0.34;
  const baseHandScale = (targetHandPx / detectedHandSpan) * handPreset.scaleFactor * settings.handScale;

  let events: FrameEvents = { slideIndex, isActionActive: false, isHeartTap: false };

  if (settings.displayMode === 'tablet') {
    events = renderTabletMode({
      ctx,
      W,
      H,
      tClamped,
      slideIndex,
      nextIndex,
      slideProgress,
      willAdvance,
      photos,
      settings,
      desk,
      media,
      handAsset,
      baseHandScale,
      editGuide,
    });
  } else if (settings.displayMode === 'book') {
    events = renderBookMode({
      ctx,
      W,
      H,
      tClamped,
      slideIndex,
      prevIndex,
      nextIndex,
      slideProgress,
      willAdvance,
      photos,
      settings,
      desk,
      media,
      handAsset,
      baseHandScale,
      editGuide,
    });
  } else {
    events = renderScrollMode({
      ctx,
      W,
      H,
      tClamped,
      slideIndex,
      nextIndex,
      slideProgress,
      willAdvance,
      photos,
      settings,
      desk,
      media,
      handAsset,
      baseHandScale,
      editGuide,
    });
  }

  // Gentle fade-out settle at the very end of exported video
  if (!isLoopingPreview && tClamped > totalDur - 0.55) {
    const fade = easeInOutCubic((tClamped - (totalDur - 0.55)) / 0.55);
    ctx.save();
    ctx.fillStyle = `rgba(12, 10, 9, ${(fade * 0.82).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  return events;
}

interface ModeRenderContext {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  tClamped: number;
  slideIndex: number;
  prevIndex?: number;
  nextIndex: number;
  slideProgress: number;
  willAdvance: boolean;
  photos: PhotoItem[];
  settings: VideoSettings;
  desk: DeskPreset;
  media: LoadedMedia;
  handAsset: ProcessedHandAsset | null;
  baseHandScale: number;
  editGuide: 'drag-photo' | 'drag-text' | null;
}

/* ============================================================================
 * MODE 1: TABLET SWIPE (Hand-only overhead desk + sleek tablet + 1:1 swipe)
 * ============================================================================ */
function renderTabletMode({
  ctx,
  W,
  H,
  tClamped,
  slideIndex,
  nextIndex,
  slideProgress,
  willAdvance,
  photos,
  settings,
  desk,
  media,
  handAsset,
  baseHandScale,
  editGuide,
}: ModeRenderContext): FrameEvents {
  const currentPhoto = photos[slideIndex] ?? photos[0];
  const nextPhoto = photos[nextIndex] ?? currentPhoto;
  if (!currentPhoto || !nextPhoto) {
    return { slideIndex: 0, isActionActive: false, isHeartTap: false };
  }
  const currentImg = media.photos[currentPhoto.id] ?? null;
  const nextImg = media.photos[nextPhoto.id] ?? null;

  // Sleek centered tablet sized generously for hand-only composition
  const padX = settings.aspectRatio === '16:9' ? W * 0.13 : W * 0.085;
  const padY = settings.aspectRatio === '9:16' ? H * 0.11 : H * 0.095;
  const frameX = padX;
  const frameY = padY;
  const frameW = W - padX * 2;
  const frameH = H - padY * 2;
  const bezel = Math.round(Math.min(frameW, frameH) * 0.028);
  const cornerRadius = 28;

  // Tablet realistic tabletop drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(12, 8, 5, 0.44)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 20;
  roundRectPath(ctx, frameX, frameY, frameW, frameH, cornerRadius);
  ctx.fillStyle = desk.bezelColor;
  ctx.fill();
  ctx.restore();

  // Metallic aluminum chamfer rim
  ctx.save();
  roundRectPath(ctx, frameX + 1, frameY + 1, frameW - 2, frameH - 2, cornerRadius - 1);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  // Subtle tiny camera lens dot centered on top bezel
  ctx.save();
  ctx.beginPath();
  ctx.arc(frameX + frameW / 2, frameY + bezel * 0.5, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#2A2A2D';
  ctx.fill();
  ctx.restore();

  const screenX = frameX + bezel;
  const screenY = frameY + bezel;
  const screenW = frameW - bezel * 2;
  const screenH = frameH - bezel * 2;
  const innerRadius = Math.max(10, cornerRadius - bezel * 0.7);

  // Choreography timing
  const doHeartTap = settings.enableHearts && currentPhoto.liked;
  const heartReachStart = 0.20;
  const heartTapMoment = 0.34;
  const heartRetreatEnd = 0.50;

  const swipeReachStart = 0.59;
  const swipeTouchMoment = 0.71;
  const swipeEndMoment = 0.91;
  const swipeLiftEnd = 0.99;

  let swipeProgress = 0;
  let isActionActive = false;
  if (willAdvance && slideProgress >= swipeTouchMoment) {
    if (slideProgress <= swipeEndMoment) {
      const u = (slideProgress - swipeTouchMoment) / (swipeEndMoment - swipeTouchMoment);
      swipeProgress = minJerk(u);
      isActionActive = true;
    } else {
      swipeProgress = 1;
    }
  }

  // Draw photos inside clipped tablet glass
  ctx.save();
  roundRectPath(ctx, screenX, screenY, screenW, screenH, innerRadius);
  ctx.clip();

  ctx.fillStyle = '#111111';
  ctx.fillRect(screenX, screenY, screenW, screenH);

  const kbScale = 1 + slideProgress * 0.04;
  const kbPanX = Math.sin(slideIndex * 1.7 + slideProgress * 1.0) * 7;
  const kbPanY = Math.cos(slideIndex * 2.1 + slideProgress * 0.8) * 5;

  if (settings.swipeStyle === 'slide') {
    const gap = 18;
    const offset = -swipeProgress * (screenW + gap);
    drawFittedPhoto(
      ctx,
      currentImg,
      screenX + offset,
      screenY,
      screenW,
      screenH,
      settings.photoFit,
      kbScale,
      kbPanX,
      kbPanY,
      currentPhoto.scale,
      currentPhoto.offsetX,
      currentPhoto.offsetY,
      Boolean(currentPhoto.isBlackAndWhite)
    );
    if (willAdvance && swipeProgress > 0.001) {
      drawFittedPhoto(
        ctx,
        nextImg,
        screenX + screenW + gap + offset,
        screenY,
        screenW,
        screenH,
        settings.photoFit,
        1,
        0,
        0,
        nextPhoto.scale,
        nextPhoto.offsetX,
        nextPhoto.offsetY,
        Boolean(nextPhoto.isBlackAndWhite)
      );
    }
  } else if (settings.swipeStyle === 'polaroid') {
    const matGrad = ctx.createLinearGradient(screenX, screenY, screenX + screenW, screenY + screenH);
    matGrad.addColorStop(0, '#F3EEE7');
    matGrad.addColorStop(1, '#E5DDD0');
    ctx.fillStyle = matGrad;
    ctx.fillRect(screenX, screenY, screenW, screenH);

    const cardW = screenW * 0.84;
    const cardH = screenH * 0.84;

    if (willAdvance) {
      ctx.save();
      const underScale = lerp(0.93, 1.0, easeOutCubic(swipeProgress));
      const underRot = lerp(0.032, 0, swipeProgress);
      ctx.translate(screenX + screenW / 2, screenY + screenH / 2);
      ctx.rotate(underRot);
      ctx.scale(underScale, underScale);
      drawPolaroidCard(
        ctx,
        nextImg,
        nextPhoto.caption,
        -cardW / 2,
        -cardH / 2,
        cardW,
        cardH,
        settings.photoFit,
        1,
        nextPhoto.scale,
        nextPhoto.offsetX,
        nextPhoto.offsetY,
        Boolean(nextPhoto.isBlackAndWhite)
      );
      ctx.restore();
    }

    ctx.save();
    const tossX = -swipeProgress * (screenW * 1.18);
    const tossY = -Math.sin(swipeProgress * Math.PI) * 26;
    const tossRot = -swipeProgress * 0.18;
    const liftScale = 1 + Math.sin(swipeProgress * Math.PI) * 0.035;
    ctx.translate(screenX + screenW / 2 + tossX, screenY + screenH / 2 + tossY);
    ctx.rotate(tossRot);
    ctx.scale(liftScale, liftScale);
    drawPolaroidCard(
      ctx,
      currentImg,
      currentPhoto.caption,
      -cardW / 2,
      -cardH / 2,
      cardW,
      cardH,
      settings.photoFit,
      kbScale,
      currentPhoto.scale,
      currentPhoto.offsetX,
      currentPhoto.offsetY,
      Boolean(currentPhoto.isBlackAndWhite)
    );
    ctx.restore();
  } else {
    if (willAdvance && swipeProgress > 0.001) {
      ctx.save();
      const nextScale = lerp(0.94, 1.0, easeOutCubic(swipeProgress));
      ctx.translate(screenX + screenW / 2, screenY + screenH / 2);
      ctx.scale(nextScale, nextScale);
      drawFittedPhoto(
        ctx,
        nextImg,
        -screenW / 2,
        -screenH / 2,
        screenW,
        screenH,
        settings.photoFit,
        1,
        0,
        0,
        nextPhoto.scale,
        nextPhoto.offsetX,
        nextPhoto.offsetY,
        Boolean(nextPhoto.isBlackAndWhite)
      );
      ctx.fillStyle = `rgba(10, 8, 6, ${((1 - swipeProgress) * 0.36).toFixed(3)})`;
      ctx.fillRect(-screenW / 2, -screenH / 2, screenW, screenH);
      ctx.restore();
    }

    ctx.save();
    const flipX = -swipeProgress * screenW * 1.05;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 12;
    drawFittedPhoto(
      ctx,
      currentImg,
      screenX + flipX,
      screenY,
      screenW,
      screenH,
      settings.photoFit,
      kbScale,
      kbPanX,
      kbPanY,
      currentPhoto.scale,
      currentPhoto.offsetX,
      currentPhoto.offsetY,
      Boolean(currentPhoto.isBlackAndWhite)
    );
    ctx.restore();
  }

  // Captions & pagination dots
  if (settings.swipeStyle !== 'polaroid') {
    const activeCaption = swipeProgress > 0.52 && willAdvance ? nextPhoto.caption : currentPhoto.caption;
    const hasCaption = activeCaption.trim().length > 0;
    const scrimH = hasCaption ? Math.max(82, screenH * 0.18) : Math.max(44, screenH * 0.09);

    const scrim = ctx.createLinearGradient(0, screenY + screenH - scrimH, 0, screenY + screenH);
    scrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    scrim.addColorStop(1, 'rgba(0, 0, 0, 0.66)');
    ctx.fillStyle = scrim;
    ctx.fillRect(screenX, screenY + screenH - scrimH, screenW, scrimH);

    if (hasCaption) {
      const captionAlpha =
        swipeProgress > 0.35 && swipeProgress < 0.65
          ? 1 - Math.sin(((swipeProgress - 0.35) / 0.3) * Math.PI) * 0.75
          : 1;
      ctx.save();
      ctx.globalAlpha = captionAlpha;
      const fontSize = Math.round(clamp(screenW * 0.036, 16, 26));
      ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Myanmar", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 8;
      ctx.fillText(activeCaption.trim(), screenX + screenW / 2, screenY + screenH - 30, screenW - 48);
      ctx.restore();
    }
  }

  if (photos.length > 1) {
    const activeDot = swipeProgress > 0.5 ? nextIndex : slideIndex;
    const dotCount = Math.min(photos.length, 10);
    const dotGap = 11;
    const startX = screenX + screenW / 2 - ((dotCount - 1) * dotGap) / 2;
    const dotY = screenY + screenH - 14;
    ctx.save();
    for (let i = 0; i < dotCount; i++) {
      const isActive = i === activeDot % dotCount;
      ctx.beginPath();
      ctx.arc(startX + i * dotGap, dotY, isActive ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fillStyle =
        settings.swipeStyle === 'polaroid'
          ? isActive ? 'rgba(24,24,27,0.85)' : 'rgba(24,24,27,0.25)'
          : isActive ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.38)';
      ctx.fill();
    }
    ctx.restore();
  }

  // Subtle overhead glass reflection
  const sheen = ctx.createLinearGradient(screenX, screenY, screenX + screenW * 0.75, screenY + screenH * 0.65);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
  sheen.addColorStop(0.42, 'rgba(255, 255, 255, 0.02)');
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(screenX, screenY, screenW, screenH);

  // --- Biomechanical Human Hand Kinematics ---
  const drift = humanMicroDrift(tClamped);
  const restX = screenX + screenW * 0.86;
  const restY = screenY + screenH * 0.88;

  let tipX = restX + drift.dx;
  let tipY = restY + drift.dy;
  let zLift = 0.88;
  let pressAmount = 0;
  let pronationRoll = 0;
  let extraTilt = drift.dAngle;

  let touchRippleProgress = 0;
  let touchRippleX = tipX;
  let touchRippleY = tipY;
  let heartProgress = 0;
  const heartX = screenX + screenW * 0.56;
  const heartY = screenY + screenH * 0.52;
  let isHeartTap = false;

  // Heart tap motion with minimum-jerk deceleration
  if (doHeartTap && slideProgress >= heartReachStart && slideProgress <= heartRetreatEnd) {
    if (slideProgress < heartTapMoment) {
      const u = minJerk((slideProgress - heartReachStart) / (heartTapMoment - heartReachStart));
      tipX = lerp(restX, heartX, u) + drift.dx * (1 - u);
      tipY = lerp(restY, heartY, u) - Math.sin(u * Math.PI) * 18 + drift.dy * (1 - u);
      zLift = lerp(0.88, 0.0, Math.pow(u, 1.45));
      pressAmount = u > 0.84 ? (u - 0.84) / 0.16 : 0;
    } else {
      const u = minJerk((slideProgress - heartTapMoment) / (heartRetreatEnd - heartTapMoment));
      tipX = lerp(heartX, restX, u) + drift.dx * u;
      tipY = lerp(heartY, restY, u) - Math.sin(u * Math.PI) * 14 + drift.dy * u;
      zLift = lerp(0.0, 0.88, easeOutCubic(u));
      pressAmount = u < 0.16 ? 1 - u / 0.16 : 0;
      touchRippleProgress = clamp(u * 2.0, 0, 1);
      touchRippleX = heartX;
      touchRippleY = heartY;
    }
  }

  if (doHeartTap && slideProgress >= heartTapMoment) {
    heartProgress = clamp((slideProgress - heartTapMoment) / 0.34, 0, 1);
    if (slideProgress >= heartTapMoment && slideProgress < heartTapMoment + 0.06) {
      isHeartTap = true;
    }
  }

  // Lifelike human swipe with elbow arc, micro-anticipation, 1:1 photo coupling & ballistic flick follow-through
  if (willAdvance && slideProgress >= swipeReachStart) {
    const startX = screenX + screenW * 0.79;
    const endX = screenX + screenW * 0.18;
    const baseSwipeY = screenY + screenH * 0.62;

    if (slideProgress < swipeTouchMoment) {
      const rawU = (slideProgress - swipeReachStart) / (swipeTouchMoment - swipeReachStart);
      const u = minJerk(rawU);
      // Natural curved overhead approach arc toward right side of screen
      tipX = lerp(restX, startX, u) + Math.sin(u * Math.PI) * 14;
      tipY = lerp(restY, baseSwipeY, u) - Math.sin(u * Math.PI) * 24;
      zLift = lerp(0.88, 0.0, Math.pow(u, 1.4));
      pressAmount = u > 0.82 ? (u - 0.82) / 0.18 : 0;
      pronationRoll = lerp(0.05, 0, u);
    } else if (slideProgress <= swipeEndMoment) {
      // Natural elbow arc bows gently upward mid-swipe; 1:1 locked horizontally to swipeProgress
      tipX = lerp(startX, endX, swipeProgress);
      tipY = baseSwipeY - Math.sin(swipeProgress * Math.PI) * (screenH * 0.048);
      zLift = 0.0;
      pressAmount = 0.9;
      pronationRoll = Math.sin(swipeProgress * Math.PI) * -0.18;
      extraTilt = lerp(0.04, -0.09, swipeProgress);

      const touchElapsed = (slideProgress - swipeTouchMoment) / 0.1;
      touchRippleProgress = clamp(touchElapsed, 0, 1);
      touchRippleX = startX;
      touchRippleY = baseSwipeY;

      // Subtle glassy fingertip glide sheen
      const trailLen = Math.min(68, swipeProgress * 115);
      if (trailLen > 8) {
        const trailGrad = ctx.createLinearGradient(tipX, tipY, tipX + trailLen, tipY + 5);
        trailGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
        trailGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.save();
        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX + trailLen, tipY + 4);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Ballistic follow-through inertia: continues slightly left as finger lifts off glass, then relaxes home
      const rawU = (slideProgress - swipeEndMoment) / (swipeLiftEnd - swipeEndMoment);
      const u = minJerk(rawU);
      const inertiaX = -Math.sin(Math.min(1, rawU * 2.2) * Math.PI) * 18;
      tipX = lerp(endX, restX, u) + inertiaX;
      tipY = lerp(baseSwipeY, restY, u) - Math.sin(u * Math.PI) * 26;
      zLift = lerp(0.0, 0.88, easeOutCubic(rawU));
      pronationRoll = lerp(-0.12, 0.04, u);
      extraTilt = lerp(-0.09, 0, u);
    }
  }

  if (touchRippleProgress > 0 && touchRippleProgress < 1) {
    drawTouchRipple(ctx, touchRippleX, touchRippleY, touchRippleProgress, baseHandScale);
  }
  if (heartProgress > 0 && heartProgress < 1) {
    drawHeartReaction(ctx, heartX, heartY, heartProgress, baseHandScale);
  }

  ctx.restore(); // end tablet screen clip

  if (editGuide === 'drag-photo') {
    drawEditPhotoGuide(ctx, screenX, screenY, screenW, screenH, innerRadius);
  }

  drawOpeningTitle(ctx, settings.titleText, tClamped, W, frameY - 24, W * 0.86);
  drawDeskTextOverlay(ctx, W, H, settings, editGuide === 'drag-text');

  const wristAngle = computeBiomechanicalAngle(tipX, tipY, W, H, extraTilt);
  drawRealHand({
    ctx,
    asset: handAsset,
    tipX,
    tipY,
    zLift,
    angle: wristAngle,
    scale: baseHandScale,
    armLength: settings.armLength,
    pressAmount,
    pronationRoll,
    deskId: settings.deskId,
  });

  return { slideIndex, isActionActive, isHeartTap };
}

/* ============================================================================
 * MODE 2: BOOK PAGE-TURN (Open Hardcover Photo Book with 3D-Curled Page Flip)
 * ============================================================================ */
function renderBookMode({
  ctx,
  W,
  H,
  tClamped,
  slideIndex,
  prevIndex = -1,
  nextIndex,
  slideProgress,
  willAdvance,
  photos,
  settings,
  media,
  handAsset,
  baseHandScale,
  editGuide,
}: ModeRenderContext): FrameEvents {
  const currentPhoto = photos[slideIndex] ?? photos[0];
  const nextPhoto = photos[nextIndex] ?? currentPhoto;
  if (!currentPhoto || !nextPhoto) {
    return { slideIndex: 0, isActionActive: false, isHeartTap: false };
  }
  const prevPhoto = prevIndex >= 0 && prevIndex < photos.length ? photos[prevIndex] : null;

  const currentImg = media.photos[currentPhoto.id] ?? null;
  const nextImg = media.photos[nextPhoto.id] ?? null;
  const prevImg = prevPhoto ? media.photos[prevPhoto.id] ?? null : null;

  // Determine exact single-page aspect ratio (default 'auto' locks 1:1 to uploaded image dimensions)
  const firstLoadedImg =
    photos.map((p) => media.photos[p.id]).find((im) => im && im.complete && im.naturalWidth > 0 && im.naturalHeight > 0) ??
    currentImg;
  const autoAspect =
    firstLoadedImg && firstLoadedImg.complete && firstLoadedImg.naturalWidth > 0 && firstLoadedImg.naturalHeight > 0
      ? clamp(firstLoadedImg.naturalWidth / firstLoadedImg.naturalHeight, 0.4, 2.4)
      : 0.82;

  const baseAspect =
    settings.bookPageAspect === 'portrait'
      ? 3 / 4
      : settings.bookPageAspect === 'square'
        ? 1
        : settings.bookPageAspect === 'landscape'
          ? 4 / 3
          : autoAspect;

  const safeWScale = clamp(settings.bookWidthScale || 1, 0.65, 1.35);
  const safeHScale = clamp(settings.bookHeightScale || 1, 0.65, 1.35);
  const effectiveAspect = clamp(baseAspect * (safeWScale / safeHScale), 0.35, 2.5);

  const coverBorder =
    settings.bookCoverStyle === 'frameless'
      ? Math.min(4, Math.max(0, settings.bookBorderWidth))
      : clamp(settings.bookBorderWidth, 0, 22);
  const stackThickness = settings.bookCoverStyle === 'frameless' ? 5 : 9;

  // Base fit area at 100% scale, allowing bookScale up to 1.15 cleanly without overflowing canvas
  const baseAvailW = Math.max(140, W * 0.86 - coverBorder * 2 - stackThickness * 2);
  const baseAvailH = Math.max(140, H * 0.72 - coverBorder * 2);
  const fitPageW = Math.min(baseAvailW / 2, baseAvailH * effectiveAspect);
  const fitPageH = fitPageW / effectiveAspect;

  const maxScaleW = (W * 0.96 - coverBorder * 2 - stackThickness * 2) / Math.max(1, 2 * fitPageW);
  const maxScaleH = (H * 0.88 - coverBorder * 2) / Math.max(1, fitPageH);
  const appliedScale = clamp(settings.bookScale || 1, 0.55, Math.min(1.2, maxScaleW, maxScaleH));

  const pageW = Math.max(60, Math.round(fitPageW * appliedScale));
  const pageH = Math.max(60, Math.round(fitPageH * appliedScale));
  const bookW = pageW * 2 + stackThickness * 2;
  const bookH = pageH;
  const bookX = Math.round((W - bookW) / 2);
  const bookY = Math.round((H - bookH) / 2 - (settings.aspectRatio === '9:16' ? H * 0.025 : 0));

  // 1) Custom Hardcover Book Shadow + Cover Board Design
  const coverX = bookX - coverBorder;
  const coverY = bookY - coverBorder;
  const coverW = bookW + coverBorder * 2;
  const coverH = bookH + coverBorder * 2;
  const coverRadius = settings.bookCoverStyle === 'frameless' ? 3 : 10;

  ctx.save();
  ctx.shadowColor = 'rgba(12, 8, 4, 0.44)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 18;
  roundRectPath(ctx, coverX, coverY, coverW, coverH, coverRadius);
  ctx.fillStyle = settings.bookCoverColor || '#2B2522';
  ctx.fill();
  ctx.restore();

  if (coverBorder >= 5 && settings.bookCoverStyle === 'classic') {
    ctx.save();
    const inset = Math.max(2, Math.round(coverBorder * 0.36));
    roundRectPath(ctx, coverX + inset, coverY + inset, coverW - inset * 2, coverH - inset * 2, Math.max(3, coverRadius - 3));
    ctx.strokeStyle = 'rgba(218, 188, 134, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  } else if (coverBorder >= 5 && settings.bookCoverStyle === 'linen') {
    ctx.save();
    const inset = Math.max(2, Math.round(coverBorder * 0.4));
    roundRectPath(ctx, coverX + inset, coverY + inset, coverW - inset * 2, coverH - inset * 2, Math.max(3, coverRadius - 3));
    ctx.strokeStyle = isColorDark(settings.bookCoverColor) ? 'rgba(245, 238, 224, 0.35)' : 'rgba(92, 78, 62, 0.36)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  } else if (coverBorder >= 4 && settings.bookCoverStyle === 'royal') {
    ctx.save();
    const inset = Math.max(2, Math.round(coverBorder * 0.32));
    roundRectPath(ctx, coverX + inset, coverY + inset, coverW - inset * 2, coverH - inset * 2, Math.max(3, coverRadius - 3));
    ctx.strokeStyle = 'rgba(232, 198, 126, 0.56)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Ornate metallic gold corner brackets
    const cornerLen = Math.min(26, Math.round(Math.min(coverW, coverH) * 0.08));
    ctx.strokeStyle = '#E6C67A';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const corners: [number, number, number, number][] = [
      [coverX + 2, coverY + 2, 1, 1],
      [coverX + coverW - 2, coverY + 2, -1, 1],
      [coverX + 2, coverY + coverH - 2, 1, -1],
      [coverX + coverW - 2, coverY + coverH - 2, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * cornerLen, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * cornerLen);
      ctx.stroke();
    }
    ctx.restore();
  }

  const spineX = bookX + bookW / 2;
  const leftPageX = bookX + stackThickness;
  const rightPageX = spineX;

  // 2) Stacked paper edge thickness strips on far left & far right
  drawPaperEdgeStack(ctx, bookX, bookY + 2, stackThickness, pageH - 4, 'left');
  drawPaperEdgeStack(ctx, spineX + pageW, bookY + 2, stackThickness, pageH - 4, 'right');

  // Choreography timing for realistic page flip
  const reachStart = 0.54;
  const grabMoment = 0.65;
  const flipEndMoment = 0.92;
  const settleEnd = 0.99;

  let turnProgress = 0;
  let isActionActive = false;
  if (willAdvance && slideProgress >= grabMoment) {
    if (slideProgress <= flipEndMoment) {
      const u = (slideProgress - grabMoment) / (flipEndMoment - grabMoment);
      turnProgress = minJerk(u);
      isActionActive = true;
    } else {
      turnProgress = 1;
    }
  }

  // 3) Static Left Page (shows previous photo zero-margin full-bleed, or archival cover page on Slide 0)
  drawBookPageSurface(ctx, leftPageX, bookY, pageW, pageH, 'left');
  if (prevPhoto) {
    drawBookPagePhotoLayout(
      ctx,
      prevImg,
      prevPhoto.caption,
      leftPageX,
      bookY,
      pageW,
      pageH,
      settings.photoFit,
      'left',
      prevPhoto.scale,
      prevPhoto.offsetX,
      prevPhoto.offsetY,
      Boolean(prevPhoto.isBlackAndWhite)
    );
  } else {
    drawBookChapterLeftPage(ctx, settings.titleText || 'Memory Album', photos.length, leftPageX, bookY, pageW, pageH);
  }

  // 4) Underlying Right Page (zero-margin exact fit; reveals NEXT photo underneath during flip!)
  drawBookPageSurface(ctx, rightPageX, bookY, pageW, pageH, 'right');
  const underRightPhoto = willAdvance && turnProgress > 0.001 ? nextPhoto : currentPhoto;
  const underRightImg = willAdvance && turnProgress > 0.001 ? nextImg : currentImg;
  drawBookPagePhotoLayout(
    ctx,
    underRightImg,
    underRightPhoto.caption,
    rightPageX,
    bookY,
    pageW,
    pageH,
    settings.photoFit,
    'right',
    underRightPhoto.scale,
    underRightPhoto.offsetX,
    underRightPhoto.offsetY,
    Boolean(underRightPhoto.isBlackAndWhite)
  );

  // 5) Real-Time 3D-Curled Turning Page!
  if (willAdvance && turnProgress > 0.001 && turnProgress < 0.999) {
    const curlLiftArc = Math.sin(turnProgress * Math.PI); // 0 -> 1 -> 0 at spine apex

    if (turnProgress <= 0.5) {
      // First half of turn: Right page lifts and folds smoothly from right edge toward center spine
      const p = turnProgress / 0.5; // 0..1
      const visibleW = Math.max(2, pageW * (1 - p));
      const foldEdgeX = spineX + visibleW;

      // Cast shadow thrown by the curling page onto the newly revealed next page on the right
      const shadowW = Math.min(pageW - visibleW + 42, 76 * curlLiftArc + 14);
      const castGrad = ctx.createLinearGradient(foldEdgeX, 0, foldEdgeX + shadowW, 0);
      castGrad.addColorStop(0, `rgba(18, 12, 8, ${(0.34 * curlLiftArc + 0.08).toFixed(3)})`);
      castGrad.addColorStop(1, 'rgba(18, 12, 8, 0)');
      ctx.fillStyle = castGrad;
      ctx.fillRect(foldEdgeX, bookY, Math.min(shadowW, rightPageX + pageW - foldEdgeX), pageH);

      // Draw narrowing right-hand turning page with horizontal perspective scale & paper highlight
      ctx.save();
      ctx.beginPath();
      ctx.rect(spineX, bookY - 24, visibleW + 2, pageH + 48);
      ctx.clip();

      ctx.translate(spineX, bookY);
      ctx.scale(visibleW / pageW, 1);
      drawBookPageSurface(ctx, 0, 0, pageW, pageH, 'right');
      drawBookPagePhotoLayout(
        ctx,
        currentImg,
        currentPhoto.caption,
        0,
        0,
        pageW,
        pageH,
        settings.photoFit,
        'right',
        currentPhoto.scale,
        currentPhoto.offsetX,
        currentPhoto.offsetY,
        Boolean(currentPhoto.isBlackAndWhite)
      );

      // Cylindrical specular paper curvature highlight near the lifted fold edge
      const curlShade = ctx.createLinearGradient(pageW * 0.65, 0, pageW, 0);
      curlShade.addColorStop(0, 'rgba(0, 0, 0, 0)');
      curlShade.addColorStop(0.55, `rgba(255, 255, 255, ${(0.38 * curlLiftArc).toFixed(3)})`);
      curlShade.addColorStop(0.88, `rgba(0, 0, 0, ${(0.18 * curlLiftArc).toFixed(3)})`);
      curlShade.addColorStop(1, `rgba(0, 0, 0, ${(0.32 * curlLiftArc).toFixed(3)})`);
      ctx.fillStyle = curlShade;
      ctx.fillRect(0, 0, pageW, pageH);
      ctx.restore();
    } else {
      // Second half of turn: Page unfolds across spine onto the left page!
      const p = (turnProgress - 0.5) / 0.5; // 0..1
      const visibleW = Math.max(2, pageW * p);
      const foldEdgeX = spineX - visibleW;

      // Cast shadow onto the old left page underneath as the turned page settles down
      const shadowW = Math.min(foldEdgeX - leftPageX, 68 * curlLiftArc + 12);
      if (shadowW > 0) {
        const castGrad = ctx.createLinearGradient(foldEdgeX, 0, foldEdgeX - shadowW, 0);
        castGrad.addColorStop(0, `rgba(18, 12, 8, ${(0.32 * curlLiftArc + 0.06).toFixed(3)})`);
        castGrad.addColorStop(1, 'rgba(18, 12, 8, 0)');
        ctx.fillStyle = castGrad;
        ctx.fillRect(foldEdgeX - shadowW, bookY, shadowW, pageH);
      }

      // Turned sheet unfolding onto left page (displays the just-read currentPhoto now resting on left!)
      ctx.save();
      ctx.beginPath();
      ctx.rect(foldEdgeX, bookY - 24, visibleW + 2, pageH + 48);
      ctx.clip();

      ctx.translate(spineX, bookY);
      ctx.scale(visibleW / pageW, 1);
      ctx.translate(-pageW, 0);
      drawBookPageSurface(ctx, 0, 0, pageW, pageH, 'left');
      drawBookPagePhotoLayout(
        ctx,
        currentImg,
        currentPhoto.caption,
        0,
        0,
        pageW,
        pageH,
        settings.photoFit,
        'left',
        currentPhoto.scale,
        currentPhoto.offsetX,
        currentPhoto.offsetY,
        Boolean(currentPhoto.isBlackAndWhite)
      );

      // Cylindrical lighting gradient along unfolding curl
      const curlShade = ctx.createLinearGradient(0, 0, pageW * 0.4, 0);
      curlShade.addColorStop(0, `rgba(0, 0, 0, ${(0.22 * curlLiftArc).toFixed(3)})`);
      curlShade.addColorStop(0.35, `rgba(255, 255, 255, ${(0.36 * curlLiftArc).toFixed(3)})`);
      curlShade.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = curlShade;
      ctx.fillRect(0, 0, pageW, pageH);
      ctx.restore();
    }
  }

  // Center recessed spine gutter shadow on top of both pages
  const spineGrad = ctx.createLinearGradient(spineX - 24, 0, spineX + 24, 0);
  spineGrad.addColorStop(0, 'rgba(20, 14, 8, 0)');
  spineGrad.addColorStop(0.46, 'rgba(20, 14, 8, 0.24)');
  spineGrad.addColorStop(0.5, 'rgba(10, 6, 3, 0.36)');
  spineGrad.addColorStop(0.54, 'rgba(20, 14, 8, 0.22)');
  spineGrad.addColorStop(1, 'rgba(20, 14, 8, 0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(spineX - 24, bookY, 48, pageH);

  // --- Biomechanical Human Page-Turning Hand Motion ---
  const drift = humanMicroDrift(tClamped);
  const restX = rightPageX + pageW * 0.92;
  const restY = bookY + pageH * 0.96;

  // Target bottom-right page corner for gripping & flipping
  const grabX = rightPageX + pageW * 0.93;
  const grabY = bookY + pageH * 0.80;
  const landLeftX = leftPageX + pageW * 0.14;
  const landLeftY = bookY + pageH * 0.78;

  let tipX = restX + drift.dx;
  let tipY = restY + drift.dy;
  let zLift = 0.76;
  let pressAmount = 0;
  let pronationRoll = 0;
  let extraTilt = drift.dAngle;

  if (willAdvance && slideProgress >= reachStart) {
    if (slideProgress < grabMoment) {
      // Smooth reach to bottom-right paper corner + gentle pinch touch
      const u = minJerk((slideProgress - reachStart) / (grabMoment - reachStart));
      tipX = lerp(restX, grabX, u);
      tipY = lerp(restY, grabY, u) - Math.sin(u * Math.PI) * 14;
      zLift = lerp(0.76, 0.02, Math.pow(u, 1.4));
      pressAmount = u > 0.78 ? (u - 0.78) / 0.22 : 0;
      extraTilt = lerp(0, 0.06, u);
    } else if (slideProgress <= flipEndMoment) {
      // High parabolic arc lifting paper over the center spine & laying it gently onto left page!
      const arcLift = Math.sin(turnProgress * Math.PI);
      tipX = lerp(grabX, landLeftX, turnProgress);
      tipY = lerp(grabY, landLeftY, turnProgress) - arcLift * (pageH * 0.17);
      zLift = 0.06 + arcLift * 0.88; // Rises high over the book spine, descends softly onto left page!
      pronationRoll = Math.sin(turnProgress * Math.PI) * -0.55; // Realistic wrist turnover mid-flip
      extraTilt = lerp(0.06, -0.22, turnProgress);
      pressAmount = turnProgress > 0.88 ? (turnProgress - 0.88) / 0.12 : 0;
    } else {
      // Gentle settle-lift off left page and return naturally to resting corner
      const u = minJerk((slideProgress - flipEndMoment) / (settleEnd - flipEndMoment));
      tipX = lerp(landLeftX, restX, u);
      tipY = lerp(landLeftY, restY, u) - Math.sin(u * Math.PI) * 28;
      zLift = lerp(0.12, 0.76, easeOutCubic(u));
      pronationRoll = lerp(-0.22, 0, u);
      extraTilt = lerp(-0.22, 0, u);
    }
  }

  if (editGuide === 'drag-photo') {
    drawEditPhotoGuide(ctx, rightPageX, bookY, pageW, pageH, 2);
  }

  drawDeskTextOverlay(ctx, W, H, settings, editGuide === 'drag-text');

  const wristAngle = computeBiomechanicalAngle(tipX, tipY, W, H, extraTilt);
  drawRealHand({
    ctx,
    asset: handAsset,
    tipX,
    tipY,
    zLift,
    angle: wristAngle,
    scale: baseHandScale,
    armLength: settings.armLength,
    pressAmount,
    pronationRoll,
    deskId: settings.deskId,
  });

  return { slideIndex, isActionActive, isHeartTap: false };
}

function drawPaperEdgeStack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  side: 'left' | 'right'
): void {
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  if (side === 'left') {
    grad.addColorStop(0, '#CFC6B8');
    grad.addColorStop(1, '#EFE8DC');
  } else {
    grad.addColorStop(0, '#EFE8DC');
    grad.addColorStop(1, '#CFC6B8');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Fine stacked sheet lines
  ctx.strokeStyle = 'rgba(110, 95, 78, 0.25)';
  ctx.lineWidth = 1;
  for (let dx = 2; dx < w; dx += 2.5) {
    ctx.beginPath();
    ctx.moveTo(x + dx, y);
    ctx.lineTo(x + dx, y + h);
    ctx.stroke();
  }
}

function drawBookPageSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  side: 'left' | 'right'
): void {
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  if (side === 'left') {
    grad.addColorStop(0, '#F3EDE2');
    grad.addColorStop(0.84, '#FAF6EE');
    grad.addColorStop(1, '#E6DDD0');
  } else {
    grad.addColorStop(0, '#E6DDD0');
    grad.addColorStop(0.16, '#FAF6EE');
    grad.addColorStop(1, '#F3EDE2');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
}

function drawBookChapterLeftPage(
  ctx: CanvasRenderingContext2D,
  title: string,
  totalPhotos: number,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const pad = Math.round(w * 0.12);
  ctx.save();
  ctx.strokeStyle = 'rgba(120, 102, 82, 0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + pad, y + pad, w - pad * 2, h - pad * 2);

  const fontSize = Math.round(clamp(w * 0.082, 16, 28));
  ctx.font = `600 ${fontSize}px "Bricolage Grotesque", "Noto Sans Myanmar", sans-serif`;
  ctx.fillStyle = '#2B241E';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, x + w / 2, y + h * 0.46, w - pad * 2.6);

  ctx.strokeStyle = 'rgba(165, 138, 104, 0.5)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.36, y + h * 0.54);
  ctx.lineTo(x + w * 0.64, y + h * 0.54);
  ctx.stroke();

  ctx.font = `400 ${Math.round(clamp(w * 0.044, 11, 15))}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#7A6E62';
  ctx.fillText(`${String(totalPhotos).padStart(2, '0')} MOMENTS`, x + w / 2, y + h * 0.61);
  ctx.restore();
}

function drawBookPagePhotoLayout(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  caption: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fit: 'cover' | 'contain',
  side: 'left' | 'right',
  photoScale = 1,
  photoOffsetX = 0,
  photoOffsetY = 0,
  isBlackAndWhite = false
): void {
  // Zero-margin full-bleed edge-to-edge photo filling 100% of the book page surface
  drawFittedPhoto(
    ctx,
    img,
    x,
    y,
    w,
    h,
    fit,
    1,
    0,
    0,
    photoScale,
    photoOffsetX,
    photoOffsetY,
    isBlackAndWhite
  );

  // Subtle realistic paper-bend shading near the binding spine so the full-bleed print looks bound
  const creaseW = Math.max(12, Math.round(w * 0.12));
  ctx.save();
  if (side === 'left') {
    const crease = ctx.createLinearGradient(x + w - creaseW, 0, x + w, 0);
    crease.addColorStop(0, 'rgba(18, 12, 6, 0)');
    crease.addColorStop(1, 'rgba(18, 12, 6, 0.22)');
    ctx.fillStyle = crease;
    ctx.fillRect(x + w - creaseW, y, creaseW, h);
  } else {
    const crease = ctx.createLinearGradient(x, 0, x + creaseW, 0);
    crease.addColorStop(0, 'rgba(18, 12, 6, 0.22)');
    crease.addColorStop(1, 'rgba(18, 12, 6, 0)');
    ctx.fillStyle = crease;
    ctx.fillRect(x, y, creaseW, h);
  }
  ctx.restore();

  // Optional caption overlaid cleanly at bottom without introducing any margin around the photo
  if (caption.trim()) {
    const scrimH = Math.max(44, Math.round(h * 0.16));
    const scrim = ctx.createLinearGradient(0, y + h - scrimH, 0, y + h);
    scrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    scrim.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
    ctx.save();
    ctx.fillStyle = scrim;
    ctx.fillRect(x, y + h - scrimH, w, scrimH);

    const capSize = Math.round(clamp(w * 0.056, 12, 18));
    ctx.font = `500 ${capSize}px "Plus Jakarta Sans", "Noto Sans Myanmar", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 6;
    ctx.fillText(caption.trim(), x + w / 2, y + h - 12, w - 20);
    ctx.restore();
  }
}

/* ============================================================================
 * MODE 3: PARCHMENT SCROLL UNROLL (Hand pulls wooden roller to unroll memories)
 * ============================================================================ */
function renderScrollMode({
  ctx,
  W,
  H,
  tClamped,
  slideIndex,
  nextIndex,
  slideProgress,
  willAdvance,
  photos,
  settings,
  media,
  handAsset,
  baseHandScale,
  editGuide,
}: ModeRenderContext): FrameEvents {
  const currentPhoto = photos[slideIndex] ?? photos[0];
  const nextPhoto = photos[nextIndex] ?? currentPhoto;
  if (!currentPhoto || !nextPhoto) {
    return { slideIndex: 0, isActionActive: false, isHeartTap: false };
  }
  const currentImg = media.photos[currentPhoto.id] ?? null;
  const nextImg = media.photos[nextPhoto.id] ?? null;

  // Grand handcrafted vertical scroll centered on the tabletop
  const scrollW =
    settings.aspectRatio === '9:16'
      ? W * 0.78
      : settings.aspectRatio === '1:1'
        ? W * 0.68
        : W * 0.56;
  const scrollX = (W - scrollW) / 2;
  const topRollerY = H * 0.095;
  const baseBottomRollerY = H * 0.845;
  const paperX = scrollX + 18;
  const paperW = scrollW - 36;

  // Pull-to-unroll choreography timing
  const reachStart = 0.52;
  const gripMoment = 0.63;
  const unrollEndMoment = 0.91;
  const releaseEnd = 0.99;

  let unrollProgress = 0;
  let isActionActive = false;
  if (willAdvance && slideProgress >= gripMoment) {
    if (slideProgress <= unrollEndMoment) {
      const u = (slideProgress - gripMoment) / (unrollEndMoment - gripMoment);
      unrollProgress = minJerk(u);
      isActionActive = true;
    } else {
      unrollProgress = 1;
    }
  }

  // As the hand pulls the bottom roller downward to unroll fresh parchment,
  // the bottom roller shifts slightly downward (+38px) under pull tension, then eases back
  const pullTension = Math.sin(unrollProgress * Math.PI);
  const bottomRollerY = baseBottomRollerY + pullTension * 42;
  const openPaperH = bottomRollerY - topRollerY;

  // 1) Scroll parchment soft tabletop drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(14, 9, 5, 0.36)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#F7EFE0';
  ctx.fillRect(paperX, topRollerY, paperW, openPaperH);
  ctx.restore();

  // 2) Clipped Parchment Paper Strip showing continuous unrolling memories!
  ctx.save();
  ctx.beginPath();
  ctx.rect(paperX, topRollerY, paperW, openPaperH);
  ctx.clip();

  // Warm antique cotton-rag parchment gradient
  const paperGrad = ctx.createLinearGradient(paperX, topRollerY, paperX + paperW, topRollerY);
  paperGrad.addColorStop(0, '#EBE0CC');
  paperGrad.addColorStop(0.08, '#FAF4E8');
  paperGrad.addColorStop(0.92, '#FAF4E8');
  paperGrad.addColorStop(1, '#EBE0CC');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(paperX, topRollerY, paperW, openPaperH);

  // Subtle decorative fine gold-brown vertical margin borders along scroll sides
  ctx.strokeStyle = 'rgba(138, 108, 74, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(paperX + 14, topRollerY);
  ctx.lineTo(paperX + 14, bottomRollerY);
  ctx.moveTo(paperX + paperW - 14, topRollerY);
  ctx.lineTo(paperX + paperW - 14, bottomRollerY);
  ctx.stroke();

  // Continuous scroll strip offset: as hand pulls bottom roller down,
  // current memory scrolls smoothly upward into the top roller while the fresh memory
  // unrolls seamlessly right out of the spinning bottom parchment roll!
  const panelSpan = openPaperH;
  const scrollShiftY = -unrollProgress * panelSpan;
  const kbScale = 1 + (1 - unrollProgress) * slideProgress * 0.03;

  drawScrollMemoryPanel(
    ctx,
    currentImg,
    currentPhoto.caption,
    slideIndex + 1,
    photos.length,
    paperX,
    topRollerY + scrollShiftY,
    paperW,
    panelSpan,
    settings.photoFit,
    kbScale,
    currentPhoto.scale,
    currentPhoto.offsetX,
    currentPhoto.offsetY,
    Boolean(currentPhoto.isBlackAndWhite)
  );

  if (willAdvance && unrollProgress > 0.001) {
    drawScrollMemoryPanel(
      ctx,
      nextImg,
      nextPhoto.caption,
      nextIndex + 1,
      photos.length,
      paperX,
      topRollerY + panelSpan + scrollShiftY,
      paperW,
      panelSpan,
      settings.photoFit,
      1,
      nextPhoto.scale,
      nextPhoto.offsetX,
      nextPhoto.offsetY,
      Boolean(nextPhoto.isBlackAndWhite)
    );
  }

  // Deep cylindrical shadows cast by the top & bottom rolled parchment cylinders onto the flat sheet
  const topRollShadow = ctx.createLinearGradient(0, topRollerY, 0, topRollerY + 42);
  topRollShadow.addColorStop(0, 'rgba(30, 18, 8, 0.42)');
  topRollShadow.addColorStop(0.45, 'rgba(30, 18, 8, 0.14)');
  topRollShadow.addColorStop(1, 'rgba(30, 18, 8, 0)');
  ctx.fillStyle = topRollShadow;
  ctx.fillRect(paperX, topRollerY, paperW, 42);

  const botRollShadow = ctx.createLinearGradient(0, bottomRollerY - 46, 0, bottomRollerY);
  botRollShadow.addColorStop(0, 'rgba(30, 18, 8, 0)');
  botRollShadow.addColorStop(0.55, 'rgba(30, 18, 8, 0.16)');
  botRollShadow.addColorStop(1, 'rgba(30, 18, 8, 0.46)');
  ctx.fillStyle = botRollShadow;
  ctx.fillRect(paperX, bottomRollerY - 46, paperW, 46);

  ctx.restore(); // end parchment clip

  // 3) Top Wooden Roller + Rolled Parchment Cylinder
  const rollSpinPhase = slideIndex * 1.4 + unrollProgress * 5.2;
  drawScrollRoller(ctx, scrollX, topRollerY, scrollW, 28, rollSpinPhase, true);

  // 4) Bottom Heavy Rolled Parchment Cylinder (visibly spins in 1:1 sync as hand pulls!)
  drawScrollRoller(ctx, scrollX, bottomRollerY, scrollW, 34, -rollSpinPhase * 1.2, false);

  drawOpeningTitle(ctx, settings.titleText, tClamped, W, topRollerY - 34, W * 0.84);

  // --- Biomechanical Human Pull-to-Unroll Hand Motion ---
  const drift = humanMicroDrift(tClamped);
  const restX = scrollX + scrollW * 0.88;
  const restY = Math.min(H * 0.94, baseBottomRollerY + 62);

  // Hand grips the bottom parchment roll near center-right, pulls downward smoothly as it unrolls
  const gripX = scrollX + scrollW * 0.62;
  const gripStartY = baseBottomRollerY + 6;
  const gripPulledY = baseBottomRollerY + 52;

  let tipX = restX + drift.dx;
  let tipY = restY + drift.dy;
  let zLift = 0.78;
  let pressAmount = 0;
  let pronationRoll = 0;
  let extraTilt = drift.dAngle;

  if (willAdvance && slideProgress >= reachStart) {
    if (slideProgress < gripMoment) {
      const u = minJerk((slideProgress - reachStart) / (gripMoment - reachStart));
      tipX = lerp(restX, gripX, u);
      tipY = lerp(restY, gripStartY, u) - Math.sin(u * Math.PI) * 14;
      zLift = lerp(0.78, 0.04, Math.pow(u, 1.4));
      pressAmount = u > 0.75 ? (u - 0.75) / 0.25 : 0;
      extraTilt = lerp(0, 0.14, u);
    } else if (slideProgress <= unrollEndMoment) {
      // Hand pulls firmly downward with slight natural diagonal arc as scroll spins open!
      const pullCurve = Math.sin(unrollProgress * Math.PI);
      tipX = gripX - pullCurve * 16;
      tipY = lerp(gripStartY, gripPulledY, Math.sin(unrollProgress * Math.PI * 0.85));
      zLift = 0.04;
      pressAmount = 0.85;
      pronationRoll = pullCurve * 0.22;
      extraTilt = 0.14 + pullCurve * 0.08;
    } else {
      const u = minJerk((slideProgress - unrollEndMoment) / (releaseEnd - unrollEndMoment));
      tipX = lerp(gripX, restX, u);
      tipY = lerp(gripStartY + 18, restY, u) - Math.sin(u * Math.PI) * 20;
      zLift = lerp(0.08, 0.78, easeOutCubic(u));
      pronationRoll = lerp(0.12, 0, u);
      extraTilt = lerp(0.14, 0, u);
    }
  }

  if (editGuide === 'drag-photo') {
    const padX = Math.round(paperW * 0.095);
    const padTop = Math.round(panelSpan * 0.095);
    drawEditPhotoGuide(
      ctx,
      paperX + padX,
      topRollerY + padTop,
      paperW - padX * 2,
      panelSpan * 0.69,
      4
    );
  }

  drawDeskTextOverlay(ctx, W, H, settings, editGuide === 'drag-text');

  const wristAngle = computeBiomechanicalAngle(tipX, tipY, W, H, extraTilt);
  drawRealHand({
    ctx,
    asset: handAsset,
    tipX,
    tipY,
    zLift,
    angle: wristAngle,
    scale: baseHandScale,
    armLength: settings.armLength,
    pressAmount,
    pronationRoll,
    deskId: settings.deskId,
  });

  return { slideIndex, isActionActive, isHeartTap: false };
}

function drawScrollMemoryPanel(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  caption: string,
  indexNum: number,
  totalCount: number,
  x: number,
  y: number,
  w: number,
  h: number,
  fit: 'cover' | 'contain',
  kbScale: number,
  photoScale = 1,
  photoOffsetX = 0,
  photoOffsetY = 0,
  isBlackAndWhite = false
): void {
  const padX = Math.round(w * 0.095);
  const padTop = Math.round(h * 0.095);
  const photoW = w - padX * 2;
  const photoH = h * 0.69;

  // Fine archival ink double-frame around the unrolled photo
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 100, 68, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x + padX - 6, y + padTop - 6, photoW + 12, photoH + 12);
  ctx.restore();

  drawFittedPhoto(
    ctx,
    img,
    x + padX,
    y + padTop,
    photoW,
    photoH,
    fit,
    kbScale,
    0,
    0,
    photoScale,
    photoOffsetX,
    photoOffsetY,
    isBlackAndWhite
  );

  if (caption.trim()) {
    const capSize = Math.round(clamp(w * 0.044, 15, 24));
    ctx.save();
    ctx.font = `500 ${capSize}px "Plus Jakarta Sans", "Noto Sans Myanmar", sans-serif`;
    ctx.fillStyle = '#3A2E24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption.trim(), x + w / 2, y + padTop + photoH + h * 0.10, photoW);
    ctx.restore();
  }

  // Quiet scroll chapter counter
  ctx.save();
  ctx.font = `400 ${Math.round(clamp(w * 0.028, 11, 14))}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#8B7965';
  ctx.textAlign = 'center';
  ctx.fillText(
    `${String(indexNum).padStart(2, '0')} / ${String(totalCount).padStart(2, '0')}`,
    x + w / 2,
    y + padTop + photoH + h * 0.165
  );
  ctx.restore();
}

function drawScrollRoller(
  ctx: CanvasRenderingContext2D,
  scrollX: number,
  centerY: number,
  scrollW: number,
  radiusH: number,
  spinPhase: number,
  isTop: boolean
): void {
  const knobW = 26;
  const rodY = centerY - 10;
  const rodH = 20;

  // Shadow under wooden rod & rolled parchment cylinder
  ctx.save();
  ctx.shadowColor = 'rgba(12, 8, 4, 0.42)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = isTop ? 6 : 10;

  // Turned dark walnut inner rod extending out on left & right sides
  const woodGrad = ctx.createLinearGradient(0, rodY, 0, rodY + rodH);
  woodGrad.addColorStop(0, '#5C3A21');
  woodGrad.addColorStop(0.32, '#8F5E3B');
  woodGrad.addColorStop(0.75, '#4A2D18');
  woodGrad.addColorStop(1, '#2D1A0C');
  ctx.fillStyle = woodGrad;
  roundRectPath(ctx, scrollX - knobW, rodY, scrollW + knobW * 2, rodH, 8);
  ctx.fill();
  ctx.restore();

  // Antique brass end-cap rings on left & right finials
  const brassGrad = ctx.createLinearGradient(0, rodY - 2, 0, rodY + rodH + 2);
  brassGrad.addColorStop(0, '#A88246');
  brassGrad.addColorStop(0.35, '#E8C884');
  brassGrad.addColorStop(0.75, '#9A7238');
  brassGrad.addColorStop(1, '#5E421B');
  ctx.fillStyle = brassGrad;
  roundRectPath(ctx, scrollX - knobW - 4, rodY - 2, 14, rodH + 4, 5);
  ctx.fill();
  roundRectPath(ctx, scrollX + scrollW + knobW - 10, rodY - 2, 14, rodH + 4, 5);
  ctx.fill();

  // Rolled thick parchment paper cylinder wrapped around the center rod
  const cylX = scrollX + 12;
  const cylW = scrollW - 24;
  const cylY = centerY - radiusH / 2;

  ctx.save();
  roundRectPath(ctx, cylX, cylY, cylW, radiusH, radiusH * 0.38);
  const cylGrad = ctx.createLinearGradient(0, cylY, 0, cylY + radiusH);
  cylGrad.addColorStop(0, '#C8B89D');
  cylGrad.addColorStop(0.26, '#FBF6EB');
  cylGrad.addColorStop(0.55, '#EFE5D1');
  cylGrad.addColorStop(0.84, '#BBA88B');
  cylGrad.addColorStop(1, '#8D7A60');
  ctx.fillStyle = cylGrad;
  ctx.fill();

  // Animated spinning paper-texture ridges so you literally SEE the roll turning!
  ctx.clip();
  ctx.strokeStyle = 'rgba(128, 102, 70, 0.22)';
  ctx.lineWidth = 1.5;
  const bandSpacing = radiusH * 0.32;
  const offset = ((spinPhase * 8) % bandSpacing + bandSpacing) % bandSpacing;
  for (let y = cylY - bandSpacing + offset; y < cylY + radiusH + bandSpacing; y += bandSpacing) {
    ctx.beginPath();
    ctx.moveTo(cylX, y);
    ctx.lineTo(cylX + cylW, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawOpeningTitle(
  ctx: CanvasRenderingContext2D,
  titleText: string,
  tClamped: number,
  W: number,
  y: number,
  maxWidth: number
): void {
  const cleanTitle = titleText.trim();
  if (!cleanTitle || tClamped >= 2.4) return;

  const fadeIn = easeOutCubic(clamp(tClamped / 0.45, 0, 1));
  const fadeOut = 1 - easeInOutCubic(clamp((tClamped - 1.75) / 0.65, 0, 1));
  const alpha = fadeIn * fadeOut;
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const fontSize = Math.round(clamp(W * 0.04, 20, 32));
  ctx.font = `600 ${fontSize}px "Bricolage Grotesque", "Noto Sans Myanmar", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(cleanTitle, W / 2, Math.max(30, y), maxWidth);
  ctx.restore();
}

function isColorDark(hex: string): boolean {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return false;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.38;
}

function drawDeskTextOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  settings: VideoSettings,
  showGuide: boolean
): void {
  const rawText = settings.deskText ?? '';
  const hasText = rawText.trim().length > 0;
  if (!hasText && !showGuide) return;

  const refScale = Math.min(W, H) / 720;
  const fontSize = Math.round(clamp(settings.deskTextSize, 14, 96) * refScale);
  const posX = (clamp(settings.deskTextX, 2, 98) / 100) * W;
  const posY = (clamp(settings.deskTextY, 2, 98) / 100) * H;
  const lines = hasText ? rawText.split('\n') : ['Desk Text'];
  const lineHeight = fontSize * 1.32;
  const maxWidth = W * 0.9;

  ctx.save();
  ctx.font = `700 ${fontSize}px "Bricolage Grotesque", "Plus Jakarta Sans", "Noto Sans Myanmar", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let maxLineW = 0;
  lines.forEach((line) => {
    const measured = Math.min(maxWidth, ctx.measureText(line || ' ').width);
    if (measured > maxLineW) maxLineW = measured;
  });
  const totalH = lines.length * lineHeight;

  if (showGuide) {
    const padX = Math.max(16, fontSize * 0.55);
    const padY = Math.max(10, fontSize * 0.35);
    const boxW = Math.max(110, maxLineW + padX * 2);
    const boxH = Math.max(38, totalH + padY * 2);

    ctx.save();
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.92)';
    ctx.fillStyle = 'rgba(225, 29, 72, 0.10)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    roundRectPath(ctx, posX - boxW / 2, posY - boxH / 2, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (hasText) {
    const darkInk = isColorDark(settings.deskTextColor);
    ctx.fillStyle = settings.deskTextColor || '#FFFFFF';
    ctx.shadowColor = darkInk ? 'rgba(255, 255, 255, 0.55)' : 'rgba(0, 0, 0, 0.58)';
    ctx.shadowBlur = darkInk ? 10 : 14;
    ctx.shadowOffsetY = darkInk ? 1 : 2;

    const startY = posY - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, posX, startY + idx * lineHeight, maxWidth);
    });
  } else if (showGuide) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 8;
    ctx.fillText('Desk Text', posX, posY, maxWidth);
  }

  ctx.restore();
}

function drawEditPhotoGuide(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  ctx.save();
  roundRectPath(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(4, radius - 2));
  ctx.strokeStyle = 'rgba(225, 29, 72, 0.92)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([9, 6]);
  ctx.stroke();

  // Subtle center crosshair ticks inside active photo frame
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy);
  ctx.lineTo(cx + 12, cy);
  ctx.moveTo(cx, cy - 12);
  ctx.lineTo(cx, cy + 12);
  ctx.stroke();
  ctx.restore();
}

function drawPolaroidCard(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  caption: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fit: 'cover' | 'contain',
  kbScale: number,
  photoScale = 1,
  photoOffsetX = 0,
  photoOffsetY = 0,
  isBlackAndWhite = false
): void {
  const padSide = Math.round(w * 0.045);
  const padTop = padSide;
  const padBottom = Math.round(h * 0.16);

  ctx.save();
  ctx.shadowColor = 'rgba(20, 16, 12, 0.28)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  roundRectPath(ctx, x, y, w, h, 8);
  ctx.fillStyle = '#FDFBF7';
  ctx.fill();
  ctx.restore();

  drawFittedPhoto(
    ctx,
    img,
    x + padSide,
    y + padTop,
    w - padSide * 2,
    h - padTop - padBottom,
    fit,
    kbScale,
    0,
    0,
    photoScale,
    photoOffsetX,
    photoOffsetY,
    isBlackAndWhite
  );

  if (caption.trim()) {
    const fontSize = Math.round(clamp(w * 0.042, 14, 22));
    ctx.save();
    ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Myanmar", sans-serif`;
    ctx.fillStyle = '#3F3A36';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption.trim(), x + w / 2, y + h - padBottom / 2, w - padSide * 2);
    ctx.restore();
  }
}

function pickSupportedMimeType(): { mimeType: string; extension: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export async function exportShortVideo(
  photos: PhotoItem[],
  settings: VideoSettings,
  media: LoadedMedia,
  onProgress: (ratio: number) => void,
  signal: AbortSignal
): Promise<ExportResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not supported in this browser.');
  }

  const { width, height } = CANVAS_DIMENSIONS[settings.aspectRatio];
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas 2D context.');
  }

  const fps = 30;
  const totalDuration = getTotalDuration(photos.length, settings.secondsPerPhoto);
  const videoStream = offscreen.captureStream(fps);

  let audioCtx: AudioContext | null = null;
  let combinedStream: MediaStream = videoStream;

  if (settings.enableAudio) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        const dest = audioCtx.createMediaStreamDestination();
        scheduleExportSoundtrack(
          audioCtx,
          dest,
          totalDuration,
          settings.secondsPerPhoto,
          photos.length,
          photos.map((p) => p.liked),
          settings.enableHearts,
          settings.displayMode
        );
        combinedStream = new MediaStream([
          ...videoStream.getVideoTracks(),
          ...dest.stream.getAudioTracks(),
        ]);
      }
    } catch {
      combinedStream = videoStream;
    }
  }

  const { mimeType, extension } = pickSupportedMimeType();
  const options: MediaRecorderOptions = mimeType
    ? { mimeType, videoBitsPerSecond: 4_800_000 }
    : { videoBitsPerSecond: 4_800_000 };

  const recorder = new MediaRecorder(combinedStream, options);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      combinedStream.getTracks().forEach((t) => t.stop());
      if (audioCtx) {
        void audioCtx.close();
        audioCtx = null;
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
      reject(new DOMException('Export cancelled', 'AbortError'));
    };

    if (signal.aborted) {
      handleAbort();
      return;
    }
    signal.addEventListener('abort', handleAbort, { once: true });

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Video recording error occurred.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', handleAbort);
      cleanup();
      const finalType = mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: finalType });
      const url = URL.createObjectURL(blob);
      onProgress(1);
      resolve({
        url,
        blob,
        mimeType: finalType,
        extension,
        sizeBytes: blob.size,
        durationSec: totalDuration,
      });
    };

    renderVideoFrame(ctx, width, height, 0, photos, settings, media, false);
    recorder.start(100);

    const startPerf = performance.now();

    const tick = (now: number) => {
      if (settled) return;
      const elapsedSec = Math.max(0, (now - startPerf) / 1000);
      const clamped = clamp(elapsedSec, 0, totalDuration);

      renderVideoFrame(ctx, width, height, clamped, photos, settings, media, false);
      onProgress(clamp(clamped / totalDuration, 0, 0.99));

      if (elapsedSec >= totalDuration) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
