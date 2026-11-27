import type { DeskId } from '../types';
import type { ProcessedHandAsset } from './handProcessor';

export interface RealHandDrawParams {
  ctx: CanvasRenderingContext2D;
  asset: ProcessedHandAsset | null;
  /** Exact screen coordinate where the index fingertip touches or hovers */
  tipX: number;
  tipY: number;
  /** Elevation above surface: 0 = touching surface, 1 = high hover */
  zLift: number;
  /** Wrist/forearm rotation angle in radians */
  angle: number;
  /** Uniform hand & finger proportion scale */
  scale: number;
  /** Independent forearm/upper-arm length multiplier (0.70..1.60) without stretching fingers */
  armLength: number;
  /** Subtle finger-pad press compression when touching glass/paper (0..1) */
  pressAmount?: number;
  /** Wrist pronation/supination 3D roll (-1..1), foreshortens hand horizontally during page turns */
  pronationRoll?: number;
  /** Active desk id for subtle ambient color harmonization */
  deskId: DeskId;
}

/**
 * Draws the two-zone anatomical full arm onto the target context:
 * - Upper Zone (fingertips, nails, knuckles, palm above wristSplitY): drawn at exact 1:1 ratio so fingers NEVER stretch.
 * - Lower Zone (bare forearm + rolled upper-arm cuff below wristSplitY): smoothly stretched/shortened
 *   along the vertical arm bone axis by `armLength`.
 * - Seamless Sleeve Tail: gently continues the bottom cuff past off-screen edges so the arm NEVER
 *   detaches or floats even during extreme left-side swipes on 16:9 widescreen canvases.
 */
function drawTwoZoneArmSlices(
  ctx: CanvasRenderingContext2D,
  asset: ProcessedHandAsset,
  armLength: number
): void {
  const { canvas, width, height, tipX, tipY, wristSplitY } = asset;
  const splitY = Math.max(tipY + 20, Math.min(height - 30, wristSplitY));

  const drawX = -tipX;
  const handTopY = -tipY;
  const handSrcH = splitY;
  const forearmSrcH = height - splitY;

  // 1) Lower Zone: Forearm & Rolled Cuff scaled cleanly along arm axis by `armLength`
  // Draw slightly overlapping (2px) behind the wrist line for an invisible, zero-seam join!
  const overlap = 2;
  const safeArmLen = Math.max(0.65, Math.min(1.75, armLength));
  const forearmDestY = splitY - tipY - overlap;
  const forearmDestH = (forearmSrcH + overlap) * safeArmLen;

  ctx.drawImage(
    canvas,
    0,
    splitY - overlap,
    width,
    forearmSrcH + overlap,
    drawX,
    forearmDestY,
    width,
    forearmDestH
  );

  // 2) Seamless Off-Canvas Upper-Arm Sleeve Extension:
  // Extends the bottom rolled-sleeve edge smoothly off-screen so extreme leftward swipes stay anchored
  const tailSrcH = Math.min(26, Math.max(8, Math.round(height * 0.03)));
  const tailExtensionH = Math.round(height * 0.55);
  ctx.drawImage(
    canvas,
    0,
    height - tailSrcH,
    width,
    tailSrcH,
    drawX,
    forearmDestY + forearmDestH - 2,
    width,
    tailExtensionH
  );

  // 3) Upper Zone: Crisp Hand & Fingers drawn strictly 1:1 (zero distortion!)
  ctx.drawImage(
    canvas,
    0,
    0,
    width,
    handSrcH,
    drawX,
    handTopY,
    width,
    handSrcH
  );
}

/**
 * Composites a full-length chroma-keyed human arm (or 3D cartoon arm) onto the canvas
 * with 1:1 fingertip anchoring, two-zone zero-distortion forearm extension,
 * dual-layer physically plausible elevation shadows, perspective depth scaling,
 * wrist pronation roll, and press micro-compression.
 */
export function drawRealHand({
  ctx,
  asset,
  tipX,
  tipY,
  zLift,
  angle,
  scale,
  armLength,
  pressAmount = 0,
  pronationRoll = 0,
  deskId,
}: RealHandDrawParams): void {
  if (!asset || asset.width === 0) return;

  // Perspective camera magnification as arm lifts toward the overhead camera
  const depthScale = scale * (1 + zLift * 0.1);
  const rollCompression = 1 - Math.abs(pronationRoll) * 0.13;
  const scaleX = depthScale * rollCompression * (1 + pressAmount * 0.016);
  const scaleY = depthScale * (1 - pressAmount * 0.015);

  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(angle);
  ctx.scale(scaleX, scaleY);

  // 1) Wide soft ambient elevation shadow cast onto desk/tablet/book/scroll
  const penumbraOffsetX = (10 + zLift * 44) / Math.max(0.5, depthScale);
  const penumbraOffsetY = (12 + zLift * 50) / Math.max(0.5, depthScale);
  const penumbraBlur = 12 + zLift * 34;
  const penumbraAlpha = deskId === 'walnut' ? 0.42 - zLift * 0.14 : 0.28 - zLift * 0.12;

  ctx.save();
  ctx.shadowColor = `rgba(14, 10, 6, ${Math.max(0.06, penumbraAlpha).toFixed(3)})`;
  ctx.shadowBlur = penumbraBlur;
  ctx.shadowOffsetX = penumbraOffsetX;
  ctx.shadowOffsetY = penumbraOffsetY;
  drawTwoZoneArmSlices(ctx, asset, armLength);
  ctx.restore();

  // 2) Tight contact occlusion shadow directly under fingertip when touching glass/paper
  if (zLift < 0.25) {
    const contactStrength = (1 - zLift / 0.25) * 0.28;
    const contactGrad = ctx.createRadialGradient(2, 6, 2, 4, 10, 28);
    contactGrad.addColorStop(0, `rgba(12, 8, 5, ${contactStrength.toFixed(3)})`);
    contactGrad.addColorStop(1, 'rgba(12, 8, 5, 0)');
    ctx.fillStyle = contactGrad;
    ctx.beginPath();
    ctx.arc(4, 10, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3) Crisp foreground full arm composite (Zero-distortion hand + custom-length forearm)
  drawTwoZoneArmSlices(ctx, asset, armLength);

  // 4) Subtle ambient warm lamplight harmonization on Evening Walnut desk
  if (deskId === 'walnut') {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const totalDrawH = asset.height * Math.max(1, armLength) + asset.height * 0.6;
    ctx.fillStyle = 'rgba(255, 178, 92, 0.08)';
    ctx.fillRect(-asset.tipX, -asset.tipY, asset.width, totalDrawH);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws a soft luminous glass touch-ripple radiating from the fingertip on tablet contact.
 */
export function drawTouchRipple(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  scale = 1
): void {
  if (progress <= 0 || progress >= 1) return;
  const alpha = (1 - progress) * 0.46;
  const radius = (10 + progress * 36) * scale;

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
  ctx.lineWidth = 2.4 * (1 - progress * 0.5) * scale;
  ctx.stroke();

  const innerGrad = ctx.createRadialGradient(x, y, 0, x, y, radius * 0.65);
  innerGrad.addColorStop(0, `rgba(255, 252, 245, ${(alpha * 0.4).toFixed(3)})`);
  innerGrad.addColorStop(1, 'rgba(255, 252, 245, 0)');
  ctx.fillStyle = innerGrad;
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws floating warm hearts when the hand double-taps a starred photo in Tablet mode.
 */
export function drawHeartReaction(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  scale = 1
): void {
  if (progress <= 0 || progress >= 1) return;

  const particles = [
    { dx: 0, dy: -progress * 74, size: 22, delay: 0, sway: Math.sin(progress * 7) * 6 },
    { dx: -22, dy: -progress * 96, size: 11, delay: 0.08, sway: Math.cos(progress * 9) * 8 },
    { dx: 20, dy: -progress * 88, size: 13, delay: 0.14, sway: Math.sin(progress * 8 + 1) * 7 },
  ];

  for (const p of particles) {
    const localP = (progress - p.delay) / (1 - p.delay);
    if (localP <= 0 || localP >= 1) continue;

    const popScale =
      localP < 0.18
        ? (localP / 0.18) * 1.18
        : localP < 0.3
          ? 1.18 - ((localP - 0.18) / 0.12) * 0.18
          : 1;
    const alpha = localP < 0.65 ? 0.94 : (1 - (localP - 0.65) / 0.35) * 0.94;

    ctx.save();
    ctx.translate(x + (p.dx + p.sway) * scale, y + p.dy * scale);
    ctx.scale(popScale * scale, popScale * scale);
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.shadowColor = 'rgba(225, 29, 72, 0.38)';
    ctx.shadowBlur = 12;

    const s = p.size;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.35);
    ctx.bezierCurveTo(0, -s * 0.15, -s * 0.68, -s * 0.15, -s * 0.68, s * 0.28);
    ctx.bezierCurveTo(-s * 0.68, s * 0.68, 0, s * 0.95, 0, s * 1.15);
    ctx.bezierCurveTo(0, s * 0.95, s * 0.68, s * 0.68, s * 0.68, s * 0.28);
    ctx.bezierCurveTo(s * 0.68, -s * 0.15, 0, -s * 0.15, 0, s * 0.35);
    ctx.closePath();

    ctx.fillStyle = '#E11D48';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.restore();
  }
}
