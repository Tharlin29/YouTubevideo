/**
 * VFX Chroma-Key, Auto Fingertip Anchor & Anatomical Wrist Split Detector
 * for tall 9:16 Full-Arm Studio Assets.
 *
 * Key capabilities:
 * 1. Adaptive background green sampling so both bright #00FF00 and softer studio greens key cleanly.
 * 2. Smooth cubic alpha matte + green spill suppression + 1px anti-alias edge polish.
 * 3. Automatic exact extended index fingertip detection (tipX, tipY).
 * 4. Automatic anatomical wrist-narrowing detection (wristSplitY) separating the crisp hand
 *    zone (never stretched!) from the forearm/upper-arm zone (smoothly extendable via Arm Length +/-).
 */

export interface ProcessedHandAsset {
  canvas: HTMLCanvasElement;
  previewDataUrl: string;
  width: number;
  height: number;
  /** Exact detected fingertip contact pad coordinate inside the processed canvas */
  tipX: number;
  tipY: number;
  /** Anatomical wrist split Y coordinate separating hand (above) from forearm/cuff (below) */
  wristSplitY: number;
}

const MAX_ARM_HEIGHT = 860;

export function processHandChromaKey(img: HTMLImageElement): ProcessedHandAsset {
  const scale = Math.min(1, MAX_ARM_HEIGHT / Math.max(1, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    return {
      canvas,
      previewDataUrl: '',
      width: w,
      height: h,
      tipX: w * 0.46,
      tipY: h * 0.12,
      wristSplitY: h * 0.46,
    };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Sample average studio green-screen background color from the 4 clean upper corners
  const sampleCoords = [
    [6, 6],
    [w - 7, 6],
    [6, Math.round(h * 0.25)],
    [w - 7, Math.round(h * 0.25)],
  ];
  let bgR = 0;
  let bgG = 255;
  let bgB = 0;
  let sampleCount = 0;
  for (const [sx, sy] of sampleCoords) {
    const idx = (Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))) * 4;
    if (data[idx + 1] > Math.max(data[idx], data[idx + 2]) + 15) {
      bgR += data[idx];
      bgG += data[idx + 1];
      bgB += data[idx + 2];
      sampleCount += 1;
    }
  }
  if (sampleCount > 0) {
    bgR /= sampleCount;
    bgG /= sampleCount;
    bgB /= sampleCount;
  }

  // Pass 1: Adaptive chroma-key alpha matte + VFX green spill suppression
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const maxRB = Math.max(r, b);
    const greenExcess = g - maxRB;
    const bgDist = Math.hypot(r - bgR, g - bgG, b - bgB);

    // Human skin tones strictly satisfy R > G > B (negative greenExcess);
    // navy, burgundy, cream, pink, powder-blue, and coral sleeves also have greenExcess <= 0.
    if ((g > 65 && greenExcess > 12) || (bgDist < 58 && g > r + 8 && g > b + 8)) {
      const low = 12;
      const high = 44;
      const t = Math.max(0, Math.min(1, (greenExcess - low) / (high - low)));
      const smooth = t * t * (3 - 2 * t);
      const alpha = Math.round((1 - smooth) * 255);
      data[i + 3] = alpha;

      if (alpha > 0) {
        const spill = Math.max(0, g - maxRB);
        data[i + 1] = Math.max(0, Math.round(g - spill * 0.9));
        data[i] = Math.min(255, Math.round(r + spill * 0.08));
      }
    } else if (greenExcess > 3 && g > 55) {
      // Despill subtle green bounce along skin edges
      data[i + 1] = Math.round(g - (greenExcess - 3) * 0.72);
    }
  }

  // Pass 2: 1px soft edge alpha refinement to eliminate any residual JPEG green fringe
  const alphaCopy = new Uint8ClampedArray(w * h);
  for (let p = 0; p < w * h; p++) {
    alphaCopy[p] = data[p * 4 + 3];
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const a = alphaCopy[idx];
      if (a > 0 && a < 250) {
        const neighbors =
          alphaCopy[idx - 1] +
          alphaCopy[idx + 1] +
          alphaCopy[idx - w] +
          alphaCopy[idx + w];
        const avg = (a * 2 + neighbors) / 6;
        data[idx * 4 + 3] = avg < 44 ? 0 : Math.round(avg);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  // Pass 3: Detect exact topmost extended index fingertip pixel automatically
  let topY = Math.round(h * 0.12);
  let sumX = 0;
  let countX = 0;
  let foundTop = false;

  for (let y = 4; y < Math.round(h * 0.45); y++) {
    for (let x = Math.round(w * 0.15); x < Math.round(w * 0.85); x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > 210) {
        if (!foundTop) {
          topY = y;
          foundTop = true;
        }
        if (y <= topY + 14) {
          sumX += x;
          countX += 1;
        }
      }
    }
    if (foundTop && y > topY + 14) break;
  }

  const tipX = countX > 0 ? sumX / countX : w * 0.46;
  // Offset gently down onto the fingertip contact pad right beneath the nail edge
  const tipY = Math.min(h - 1, topY + Math.round(h * 0.018));

  // Pass 4: Auto-detect anatomical wrist split plane (narrowest opaque row between 39% and 55% height)
  let wristSplitY = Math.round(h * 0.47);
  let minRowSpan = Infinity;
  const searchStart = Math.round(h * 0.39);
  const searchEnd = Math.round(h * 0.55);

  for (let y = searchStart; y <= searchEnd; y++) {
    let minX = w;
    let maxX = -1;
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 200) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    const span = maxX - minX;
    if (span > w * 0.12 && span < minRowSpan) {
      minRowSpan = span;
      wristSplitY = y;
    }
  }

  // Generate clean transparent preview thumbnail for the 6-card Hand Style picker
  const thumbW = 140;
  const thumbH = Math.round((thumbW * h) / w);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const tctx = thumbCanvas.getContext('2d');
  if (tctx) {
    tctx.drawImage(canvas, 0, 0, thumbW, thumbH);
  }
  const previewDataUrl = thumbCanvas.toDataURL('image/png');

  return {
    canvas,
    previewDataUrl,
    width: w,
    height: h,
    tipX,
    tipY,
    wristSplitY,
  };
}
