// Shared building blocks for the templates added in Q22 (cafe-promo-01 keeps
// its own code so its tests stay as they were). Everything is a pure function
// of its inputs; layout functions return rectangles so tests can check the
// safe zone without drawing.

import type { DrawContext } from '../../engine/context';
import { easeInOutSine } from '../../engine/easing';
import { CENTRE, coverSource, type Focus } from '../../engine/fit';
import { DEFAULT_SAFE_ZONE, safeRect, type Rect } from '../../engine/safe-zones';
import { FRAME_HEIGHT, FRAME_WIDTH } from '../../engine/scene';
import { fitText, type TextFit, type TextFitSpec } from '../../engine/text/fit';
import type { Measure } from '../../engine/text/layout';
import { progress } from '../../engine/tween';
import { cameraSource, type CameraMoveId } from '../../motion/camera';
import { drawTextIn, type TextAnimId } from '../../motion/text';
import { drawTransition } from '../../motion/transitions';
import { findTextSlot, mediaSlots, type Manifest } from '../manifest';
import type { ClipWindow, MediaHandle, TemplateInputs } from '../types';

export const SAFE: Rect = safeRect(DEFAULT_SAFE_ZONE);
export const SAFE_CX = SAFE.x + SAFE.width / 2;
export const LINE_HEIGHT = 1.2;

export function fontString(weight: number, px: number, family: string): string {
  return `${weight} ${px}px "${family}", "Noto Sans Ethiopic", sans-serif`;
}

export function measureWith(ctx: DrawContext, weight: number, family: string): Measure {
  return (text, px) => {
    ctx.font = fontString(weight, px, family);
    return ctx.measureText(text).width;
  };
}

/** The fit spec of a text slot; throws at load time if the manifest lacks it. */
export function fitSpec(m: Manifest, key: string): TextFitSpec {
  const slot = findTextSlot(m, key);
  if (!slot) throw new Error(`${m.id} needs a text slot "${key}"`);
  return slot.fit;
}

// ---- Text blocks ---------------------------------------------------------------

export interface TextBlock {
  fit: TextFit;
  rect: Rect;
  /** Centre y of each line (drawn with textBaseline 'middle'). */
  lineYs: number[];
  /** Centre x of the lines. */
  cx: number;
}

/** Fits text into its slot box and places it centred at `cx`, top at `top`. Null when empty. */
export function textBlock(text: string | undefined, spec: TextFitSpec, measure: Measure, cx: number, top: number): TextBlock | null {
  if (!text || text.trim() === '') return null;
  const fit = fitText(text, spec, measure);
  if (fit.lines.length === 0) return null;
  const lh = fit.fontPx * LINE_HEIGHT;
  const width = Math.max(...fit.lines.map((l) => measure(l, fit.fontPx)));
  return { fit, rect: { x: cx - width / 2, y: top, width, height: lh * fit.lines.length }, lineYs: fit.lines.map((_, i) => top + lh * (i + 0.5)), cx };
}

/** Same as textBlock but the block's bottom sits at `bottom`. */
export function textBlockAbove(text: string | undefined, spec: TextFitSpec, measure: Measure, cx: number, bottom: number): TextBlock | null {
  const b = textBlock(text, spec, measure, cx, 0);
  if (!b) return null;
  const dy = bottom - b.rect.height;
  return { ...b, rect: { ...b.rect, y: dy }, lineYs: b.lineYs.map((y) => y + dy) };
}

export interface Pill extends TextBlock {
  box: Rect;
}

export function pill(text: string | undefined, spec: TextFitSpec, measure: Measure, cx: number, top: number, padX: number, padY: number, minWidth = 0): Pill | null {
  const b = textBlock(text, spec, measure, cx, top + padY);
  if (!b) return null;
  const w = Math.max(minWidth, b.rect.width + 2 * padX);
  return { ...b, box: { x: cx - w / 2, y: top, width: w, height: b.rect.height + 2 * padY } };
}

/** Draws a text block with one of the motion library's text-in animations (progress 1 = fully shown). */
export function drawBlock(ctx: DrawContext, b: TextBlock, family: string, colour: string, anim: TextAnimId, p: number, weight = 700): void {
  ctx.save();
  ctx.fillStyle = colour;
  b.fit.lines.forEach((line, i) => drawTextIn(ctx, anim, p, line, b.cx, b.lineYs[i] ?? 0, b.fit.fontPx, (px) => fontString(weight, px, family)));
  ctx.restore();
}

export function drawPillBox(ctx: DrawContext, p: Pill, bg: string): void {
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(p.box.x, p.box.y, p.box.width, p.box.height, Math.min(p.box.height / 2, 48));
  ctx.fill();
}

/** Fades a whole element in and out (alpha only), for overlays. Returns false when invisible. */
export function withFade(ctx: DrawContext, t: number, inS: number, outS: number, draw: (pIn: number) => void, fade = 0.3): boolean {
  const pin = progress(t, inS, 0.6);
  const pout = progress(t, outS - fade, fade);
  if (t < inS || pout >= 1) return false;
  ctx.save();
  ctx.globalAlpha *= 1 - pout;
  draw(pin);
  ctx.restore();
  return true;
}

// ---- Overlays and taste rules --------------------------------------------------

/** An overlay's time on screen. The taste rule allows at most one at a time. */
export interface OverlayWindow {
  id: string;
  inS: number;
  outS: number;
}

/** Template-level declaration checked by tests (Q22 taste rule). */
export interface TasteDeclaration {
  /** Every transition the scene may use; must be the manifest's one family. */
  transitions: readonly string[];
  /** Text-in animations used; at most two. */
  textAnimations: readonly TextAnimId[];
  /** Overlay windows for a given video length; never overlapping. */
  overlays(durationS: number): OverlayWindow[];
}

export function overlaysOverlap(list: readonly OverlayWindow[]): boolean {
  const sorted = [...list].sort((a, b) => a.inS - b.inS);
  return sorted.some((o, i) => i > 0 && o.inS < (sorted[i - 1]?.outS ?? -Infinity));
}

// ---- Clips ------------------------------------------------------------------------

export interface PlacedClip {
  key: string;
  media: MediaHandle;
  /** Fully on screen from here. */
  start: number;
  /** Timeline time of the clip's local t = 0 (its transition in starts here). */
  playFrom: number;
  length: number;
  maxDuration: number | undefined;
}

/** Spreads the filled media slots evenly over [from, to); empty slots are skipped. */
export function placeClips(m: Manifest, inputs: TemplateInputs, from: number, to: number): PlacedClip[] {
  const present = mediaSlots(m).flatMap((s) => {
    const media = inputs.media[s.key];
    return media ? [{ key: s.key, media, maxDuration: s.maxDuration }] : [];
  });
  if (present.length === 0) return [];
  const length = (to - from) / present.length;
  const d = inputs.transition.duration;
  return present.map((c, i) => ({ ...c, start: from + i * length, playFrom: i === 0 ? from : from + i * length - d, length }));
}

export function clipWindows(clips: readonly PlacedClip[]): ClipWindow[] {
  return clips.map((c) => ({ slotKey: c.key, startS: c.start, endS: c.start + c.length }));
}

/** Draws one clip filling `dst` (cover crop): photos move with a camera move, videos play and hold their last frame. */
export function drawClipInto(ctx: DrawContext, clip: PlacedClip, t: number, inputs: TemplateInputs, dst: Rect, defaultMove: CameraMoveId | null, fps = 30): void {
  const local = Math.max(0, t - clip.playFrom);
  const focus: Focus = inputs.focus[clip.key] ?? CENTRE;
  if (clip.media.kind === 'image') {
    const move = inputs.camera?.[clip.key] ?? defaultMove;
    const src = move ? cameraSource(move, progress(local, 0, clip.length + inputs.transition.duration), clip.media.width, clip.media.height, dst.width, dst.height, { focus, ease: easeInOutSine }) : coverSource(clip.media.width, clip.media.height, dst.width, dst.height, focus);
    clip.media.draw(ctx, 0, src, dst);
    return;
  }
  const limit = Math.min(clip.media.durationS ?? Infinity, clip.maxDuration ?? Infinity);
  const clipT = Number.isFinite(limit) ? Math.min(local, Math.max(0, limit - 1 / fps)) : local;
  clip.media.draw(ctx, clipT, coverSource(clip.media.width, clip.media.height, dst.width, dst.height, focus), dst);
}

/** Draws the clip sequence at t with the manifest's one transition family. Returns false when there are no clips. */
export function drawSequence(ctx: DrawContext, clips: readonly PlacedClip[], t: number, inputs: TemplateInputs, drawOne: (clip: PlacedClip) => void): boolean {
  const first = clips[0];
  if (!first) return false;
  const d = inputs.transition.duration;
  const index = Math.max(0, Math.min(clips.length - 1, Math.floor((t - first.start) / first.length)));
  const current = clips[index];
  if (!current) return false;
  const next = clips[index + 1];
  const tStart = current.start + current.length - d;
  if (next && t >= tStart) drawTransition(ctx, inputs.transition.id, progress(t, tStart, d), () => drawOne(current), () => drawOne(next));
  else drawOne(current);
  return true;
}

// ---- Backgrounds -----------------------------------------------------------------

/** Brand colour with two slow soft circles: used when there are no clips, so an empty slot still looks finished. */
export function drawBrandBackground(ctx: DrawContext, t: number, colour: string, accent = '#ffffff'): void {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = accent;
  const a = (t / 12) * Math.PI * 2;
  ctx.beginPath();
  ctx.arc(540 + 260 * Math.cos(a), 640 + 180 * Math.sin(a), 360, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(540 - 220 * Math.cos(a * 0.7), 1320 + 160 * Math.sin(a * 0.7), 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Dark gradient at the bottom (or top) so white text reads over any picture. */
export function drawScrim(ctx: DrawContext, fromY: number, toY: number, alpha = 0.7): void {
  const g = ctx.createLinearGradient(0, fromY, 0, toY);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, Math.min(fromY, toY), FRAME_WIDTH, Math.abs(toY - fromY));
}

/** A logo fitted (contain) into a box. */
export function drawLogo(ctx: DrawContext, logo: MediaHandle, box: Rect): void {
  const s = Math.min(box.width / logo.width, box.height / logo.height);
  const w = logo.width * s;
  const h = logo.height * s;
  logo.draw(ctx, 0, { x: 0, y: 0, width: logo.width, height: logo.height }, { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h });
}

export const FULL_FRAME: Rect = { x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT };

/** Every rectangle a layout draws, for the safe-zone tests. */
export function rectsOf(...items: Array<TextBlock | Pill | Rect | null | undefined>): Rect[] {
  const out: Rect[] = [];
  for (const it of items) {
    if (!it) continue;
    if ('box' in it) out.push(it.box);
    else if ('fit' in it) out.push(it.rect);
    else out.push(it);
  }
  return out;
}
