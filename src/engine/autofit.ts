// Auto-fit (task B4, part 3): put a source of any size and rotation into the
// 1080x1920 frame. Pure geometry, plus one draw helper that uses only the
// DrawContext subset, so preview and export draw the same way.
//
// Coordinates: "display" space is the picture as the viewer sees it (after the
// phone's rotation flag); "coded" space is the pixels as stored in the file.
// Plans are in display space; `displayRectToCoded` converts for drawing.

import type { DrawContext } from './context';
import { CENTRE, containRect, coverSource, type Focus } from './fit';
import type { Rect } from './safe-zones';

export type Rotation = 0 | 90 | 180 | 270;

export interface SourceGeometry {
  /** Stored (coded) pixel size. */
  width: number;
  height: number;
  /** Clockwise rotation to apply when showing it. */
  rotation: Rotation;
}

export type FitMode = 'cover' | 'blur';

export interface FitOptions {
  mode?: FitMode;
  /** Point of interest, 0–1 in each axis of the displayed picture. Values outside are clamped. */
  focus?: Focus;
  /** > 1 crops further in (cover mode and the blurred background). */
  zoom?: number;
  frame?: { width: number; height: number };
}

export interface DrawPart {
  /** Part of the displayed picture to draw (display space). */
  src: Rect;
  /** Where it goes in the frame. */
  dst: Rect;
}

export interface FitPlan {
  mode: FitMode;
  main: DrawPart;
  /** Blur mode: a cover-filled, blurred, dimmed copy drawn first. */
  background?: DrawPart & { blurPx: number; dim: number };
}

export const FRAME = { width: 1080, height: 1920 } as const;
/** Blur radius and darkening for the background copy in blur mode. */
export const BLUR_BACKGROUND = { blurPx: 48, dim: 0.35 } as const;

export function shownSize(src: SourceGeometry): { width: number; height: number } {
  return src.rotation === 90 || src.rotation === 270 ? { width: src.height, height: src.width } : { width: src.width, height: src.height };
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);

export function clampFocus(focus: Focus): Focus {
  return { x: clamp01(focus.x), y: clamp01(focus.y) };
}

/** Makes sure a rect stays inside a `w` x `h` source (shrinks it if it is bigger). */
export function clampRect(rect: Rect, w: number, h: number): Rect {
  const width = Math.min(Math.max(0, rect.width), w);
  const height = Math.min(Math.max(0, rect.height), h);
  return {
    x: Math.min(w - width, Math.max(0, rect.x)),
    y: Math.min(h - height, Math.max(0, rect.y)),
    width,
    height,
  };
}

/** The fit plan for one source. Throws only for a source with no pixels. */
export function planFit(src: SourceGeometry, options: FitOptions = {}): FitPlan {
  if (!(src.width > 0 && src.height > 0)) throw new Error('The source has no pixels.');
  const frame = options.frame ?? FRAME;
  const focus = clampFocus(options.focus ?? CENTRE);
  const zoom = Math.max(1, options.zoom ?? 1);
  const shown = shownSize(src);
  const full: Rect = { x: 0, y: 0, width: frame.width, height: frame.height };
  const cover = (): DrawPart => ({
    src: clampRect(coverSource(shown.width, shown.height, frame.width, frame.height, focus, zoom), shown.width, shown.height),
    dst: full,
  });
  if ((options.mode ?? 'cover') === 'cover') return { mode: 'cover', main: cover() };
  // The background is drawn past the frame edges by the blur radius, so the
  // blur does not pull in dark edges.
  const b = BLUR_BACKGROUND.blurPx;
  const big = { width: frame.width + 2 * b, height: frame.height + 2 * b };
  const background: DrawPart = {
    src: clampRect(coverSource(shown.width, shown.height, big.width, big.height, focus, zoom), shown.width, shown.height),
    dst: { x: -b, y: -b, ...big },
  };
  return {
    mode: 'blur',
    background: { ...background, ...BLUR_BACKGROUND },
    main: { src: { x: 0, y: 0, width: shown.width, height: shown.height }, dst: containRect(shown.width, shown.height, full) },
  };
}

/** A display-space rect as the matching rect of stored pixels. */
export function displayRectToCoded(rect: Rect, src: SourceGeometry): Rect {
  const { width: W, height: H } = src;
  switch (src.rotation) {
    case 0:
      return { ...rect };
    case 90:
      return { x: rect.y, y: H - (rect.x + rect.width), width: rect.height, height: rect.width };
    case 180:
      return { x: W - (rect.x + rect.width), y: H - (rect.y + rect.height), width: rect.width, height: rect.height };
    case 270:
      return { x: W - (rect.y + rect.height), y: rect.x, width: rect.height, height: rect.width };
  }
}

/** Where a stored pixel shows up in display space (for tests and hit-testing). */
export function codedPointToDisplay(x: number, y: number, src: SourceGeometry): { x: number; y: number } {
  const { width: W, height: H } = src;
  switch (src.rotation) {
    case 0:
      return { x, y };
    case 90:
      return { x: H - y, y: x };
    case 180:
      return { x: W - x, y: H - y };
    case 270:
      return { x: y, y: W - x };
  }
}

/**
 * Draws stored pixels (`image` is the coded picture, e.g. a VideoFrame or an
 * ImageBitmap without orientation applied) for one part of a plan.
 */
export function drawPart(ctx: DrawContext, image: CanvasImageSource, src: SourceGeometry, part: DrawPart): void {
  const coded = displayRectToCoded(part.src, src);
  const turned = src.rotation === 90 || src.rotation === 270;
  const w = turned ? part.dst.height : part.dst.width;
  const h = turned ? part.dst.width : part.dst.height;
  ctx.save();
  ctx.translate(part.dst.x + part.dst.width / 2, part.dst.y + part.dst.height / 2);
  if (src.rotation !== 0) ctx.rotate((src.rotation * Math.PI) / 180);
  ctx.drawImage(image, coded.x, coded.y, coded.width, coded.height, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** Draws a whole plan: blurred background (if any), then the main picture. */
export function drawFitted(ctx: DrawContext, image: CanvasImageSource, src: SourceGeometry, plan: FitPlan): void {
  const bg = plan.background;
  if (bg) {
    ctx.save();
    ctx.filter = `blur(${bg.blurPx}px)`;
    drawPart(ctx, image, src, bg);
    ctx.filter = 'none';
    ctx.fillStyle = `rgba(0, 0, 0, ${bg.dim})`;
    ctx.fillRect(bg.dst.x, bg.dst.y, bg.dst.width, bg.dst.height);
    ctx.restore();
  }
  drawPart(ctx, image, src, plan.main);
}
