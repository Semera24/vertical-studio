// cafe-promo-01: up to four clips with a slide transition, a headline, a price
// pill, a phone bar, and an end card with the logo. Pure function of time.
//
// Empty slots: missing clips are skipped and the others share the time; with no
// clips at all a moving brand-colour background is used. Empty text hides its
// element. No logo: the end card moves the headline up.

import type { DrawContext } from '../../engine/context';
import { easeInOutCubic, easeOutBack, easeOutCubic } from '../../engine/easing';
import { containRect, coverSource, CENTRE } from '../../engine/fit';
import { FRAME_HEIGHT, FRAME_WIDTH } from '../../engine/scene';
import { progress } from '../../engine/tween';
import type { Measure } from '../../engine/text/layout';
import { findTextSlot, mediaSlots, parseManifest, type Manifest } from '../manifest';
import type { MediaHandle, TemplateInputs, TemplateScene } from '../types';
import manifestJson from './manifest.json';
import { clipLayout, endCardLayout, type CafeFitSpecs, type CafeLayout, type CafeText, type PillBlock, type TextBlock } from './layout';

function loadManifest(): Manifest {
  const parsed = parseManifest(manifestJson);
  if (!parsed.ok) throw new Error(`cafe-promo-01 manifest is invalid:\n${parsed.error}`);
  return parsed.manifest;
}

export const manifest = loadManifest();

function fitSpecs(m: Manifest): CafeFitSpecs {
  const spec = (key: string) => {
    const slot = findTextSlot(m, key);
    if (!slot) throw new Error(`cafe-promo-01 needs a text slot "${key}"`);
    return slot.fit;
  };
  return { headline: spec('headline'), price: spec('price'), phone: spec('phone') };
}

const SPECS = fitSpecs(manifest);
const CLIP_KEYS = mediaSlots(manifest).map((s) => ({ key: s.key, maxDuration: s.maxDuration }));

const DURATION = manifest.format.duration;
const END_CARD_S = 4;
/** Clips play until here; the end card fills the rest. */
export const CLIPS_END = DURATION - END_CARD_S;

/** Timing of the overlays (seconds). */
export const TIMES = {
  headlineIn: 0.4,
  priceIn: 8,
  priceOut: 16,
  phoneIn: 17,
  overlaysOut: CLIPS_END - 0.4,
} as const;

// ---- Small drawing helpers ----------------------------------------------------

function fontString(weight: number, px: number, family: string): string {
  return `${weight} ${px}px "${family}", "Noto Sans Ethiopic", sans-serif`;
}

function measureWith(ctx: DrawContext, weight: number, family: string): Measure {
  return (text, px) => {
    ctx.font = fontString(weight, px, family);
    return ctx.measureText(text).width;
  };
}

function drawCover(ctx: DrawContext, media: MediaHandle, localT: number, focus = CENTRE, zoom = 1): void {
  const src = coverSource(media.width, media.height, FRAME_WIDTH, FRAME_HEIGHT, focus, zoom);
  media.draw(ctx, localT, src, { x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT });
}

function drawTextBlock(ctx: DrawContext, b: TextBlock, family: string, colour: string, centreX: number): void {
  ctx.font = fontString(700, b.fit.fontPx, family);
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  b.fit.lines.forEach((line, i) => ctx.fillText(line, centreX, b.lineYs[i] ?? 0));
}

function drawPill(ctx: DrawContext, p: PillBlock, family: string, bg: string, fg: string): void {
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(p.box.x, p.box.y, p.box.width, p.box.height, p.box.height / 2);
  ctx.fill();
  drawTextBlock(ctx, p, family, fg, p.box.x + p.box.width / 2);
}

/** Applies a "pop in, fade out" transform around a box centre. */
function withAppear(ctx: DrawContext, t: number, inAt: number, outAt: number, cx: number, cy: number, kind: 'up' | 'pop', draw: () => void): void {
  const pin = progress(t, inAt, 0.5);
  const pout = progress(t, outAt, 0.3);
  if (pin <= 0 || pout >= 1) return;
  ctx.save();
  ctx.globalAlpha = Math.min(easeOutCubic(pin), 1 - pout);
  if (kind === 'up') {
    ctx.translate(0, 40 * (1 - easeOutCubic(pin)));
  } else {
    const s = 0.6 + 0.4 * easeOutBack(pin);
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
  }
  draw();
  ctx.restore();
}

// ---- Backgrounds -------------------------------------------------------------

/** Used when no clip is given: brand colour with slow drifting circles. */
function drawFallbackBackground(ctx: DrawContext, t: number, primary: string): void {
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  const shade = ctx.createLinearGradient(0, 0, 0, FRAME_HEIGHT);
  shade.addColorStop(0, 'rgba(0,0,0,0.05)');
  shade.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 3; i++) {
    const x = 540 + Math.sin(t * 0.3 + i * 2.1) * 380;
    const y = 300 + i * 600 + Math.cos(t * 0.25 + i) * 120;
    ctx.beginPath();
    ctx.arc(x, y, 260 + i * 60, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Darkens the top and bottom so white text reads over any clip. */
function drawScrims(ctx: DrawContext): void {
  const top = ctx.createLinearGradient(0, 0, 0, 760);
  top.addColorStop(0, 'rgba(0,0,0,0.6)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, FRAME_WIDTH, 760);
  const bottom = ctx.createLinearGradient(0, 1100, 0, FRAME_HEIGHT);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1100, FRAME_WIDTH, FRAME_HEIGHT - 1100);
}

// ---- Transitions (the template's one family; Q4 moves these to src/motion) ----

function drawTransition(ctx: DrawContext, family: TemplateInputs['transition']['family'], p: number, drawA: () => void, drawB: () => void): void {
  const e = easeInOutCubic(p);
  if (family === 'cut') {
    if (p < 1) drawA();
    else drawB();
    return;
  }
  if (family === 'slide') {
    ctx.save();
    ctx.translate(0, -FRAME_HEIGHT * e);
    drawA();
    ctx.restore();
    ctx.save();
    ctx.translate(0, FRAME_HEIGHT * (1 - e));
    drawB();
    ctx.restore();
    return;
  }
  // crossfade, and for now zoom-push and wipe too (implemented in Q4's motion library).
  drawA();
  ctx.save();
  ctx.globalAlpha = e;
  drawB();
  ctx.restore();
}

// ---- Scene ----------------------------------------------------------------------

interface ActiveClip {
  key: string;
  media: MediaHandle;
  /** Start of the clip's segment; it is fully on screen from here. */
  start: number;
  /** Timeline time of the clip's local t = 0: the transition into it starts here. */
  playFrom: number;
  length: number;
  maxDuration: number | undefined;
}

function activeClips(inputs: TemplateInputs): ActiveClip[] {
  const present = CLIP_KEYS.flatMap((c) => {
    const media = inputs.media[c.key];
    return media ? [{ key: c.key, media, maxDuration: c.maxDuration }] : [];
  });
  const length = present.length > 0 ? CLIPS_END / present.length : 0;
  const d = inputs.transition.duration;
  return present.map((c, i) => ({ ...c, start: i * length, playFrom: i === 0 ? 0 : i * length - d, length }));
}

function drawClip(ctx: DrawContext, clip: ActiveClip, t: number, inputs: TemplateInputs): void {
  const local = Math.max(0, t - clip.playFrom);
  const focus = inputs.focus[clip.key] ?? CENTRE;
  if (clip.media.kind === 'image') {
    // Slow push-in on stills so photos do not look frozen.
    drawCover(ctx, clip.media, 0, focus, 1 + 0.08 * progress(local, 0, clip.length));
    return;
  }
  const limit = Math.min(clip.media.durationS ?? Infinity, clip.maxDuration ?? Infinity);
  const clipT = Number.isFinite(limit) ? Math.min(local, Math.max(0, limit - 1 / 30)) : local;
  drawCover(ctx, clip.media, clipT, focus);
}

function drawClipPhase(ctx: DrawContext, t: number, inputs: TemplateInputs, clips: readonly ActiveClip[]): void {
  if (clips.length === 0) {
    drawFallbackBackground(ctx, t, inputs.theme.primary);
    return;
  }
  const d = inputs.transition.duration;
  const index = Math.min(clips.length - 1, Math.floor(t / (clips[0]?.length ?? 1)));
  const current = clips[index];
  if (!current) return;
  const next = clips[index + 1];
  const transitionStart = current.start + current.length - d;
  if (next && t >= transitionStart) {
    drawTransition(ctx, inputs.transition.family, progress(t, transitionStart, d), () => drawClip(ctx, current, t, inputs), () => drawClip(ctx, next, t, inputs));
  } else {
    drawClip(ctx, current, t, inputs);
  }
  drawScrims(ctx);
}

function drawOverlays(ctx: DrawContext, t: number, inputs: TemplateInputs, layout: CafeLayout): void {
  const family = inputs.theme.font;
  const { headline, price, phone } = layout;
  if (headline) {
    withAppear(ctx, t, TIMES.headlineIn, TIMES.overlaysOut, 0, 0, 'up', () => {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 16;
      drawTextBlock(ctx, headline, family, '#ffffff', headline.rect.x + headline.rect.width / 2);
    });
  }
  if (price) {
    const cx = price.box.x + price.box.width / 2;
    const cy = price.box.y + price.box.height / 2;
    withAppear(ctx, t, TIMES.priceIn, TIMES.priceOut, cx, cy, 'pop', () => drawPill(ctx, price, family, '#ffffff', inputs.theme.primary));
  }
  if (phone) {
    withAppear(ctx, t, TIMES.phoneIn, TIMES.overlaysOut, 0, 0, 'up', () => drawPill(ctx, phone, family, inputs.theme.primary, '#ffffff'));
  }
}

function drawEndCard(ctx: DrawContext, t: number, inputs: TemplateInputs, layout: CafeLayout): void {
  drawFallbackBackground(ctx, t, inputs.theme.primary);
  const family = inputs.theme.font;
  const local = t - CLIPS_END;
  const logo = inputs.media['logo'];
  if (logo && layout.logoBox) {
    withAppear(ctx, local, 0.2, Infinity, 0, 0, 'up', () => logo.draw(ctx, 0, { x: 0, y: 0, width: logo.width, height: logo.height }, containRect(logo.width, logo.height, layout.logoBox ?? { x: 0, y: 0, width: 0, height: 0 })));
  }
  const { headline, price, phone } = layout;
  if (headline) withAppear(ctx, local, 0.4, Infinity, 0, 0, 'up', () => drawTextBlock(ctx, headline, family, '#ffffff', headline.rect.x + headline.rect.width / 2));
  if (price) {
    const cx = price.box.x + price.box.width / 2;
    const cy = price.box.y + price.box.height / 2;
    withAppear(ctx, local, 0.7, Infinity, cx, cy, 'pop', () => drawPill(ctx, price, family, '#ffffff', inputs.theme.primary));
  }
  if (phone) withAppear(ctx, local, 1.0, Infinity, 0, 0, 'up', () => drawPill(ctx, phone, family, '#ffffff', inputs.theme.primary));
}

function textOf(inputs: TemplateInputs): CafeText {
  return { headline: inputs.text['headline'], price: inputs.text['price'], phone: inputs.text['phone'] };
}

export const scene: TemplateScene = {
  id: 'cafe-promo-01',
  render(ctx, t, inputs) {
    ctx.save();
    const measure = measureWith(ctx, 700, inputs.theme.font);
    const text = textOf(inputs);
    const clips = activeClips(inputs);
    const d = inputs.transition.duration;
    const toEndStart = CLIPS_END - d;

    if (t < toEndStart) {
      drawClipPhase(ctx, t, inputs, clips);
      drawOverlays(ctx, t, inputs, clipLayout(text, SPECS, measure));
    } else {
      const endLayout = endCardLayout(text, SPECS, measure, inputs.media['logo'] !== undefined);
      drawTransition(
        ctx,
        inputs.transition.family,
        progress(t, toEndStart, d),
        () => drawClipPhase(ctx, t, inputs, clips),
        () => drawEndCard(ctx, Math.max(t, CLIPS_END), inputs, endLayout),
      );
    }
    ctx.restore();
  },
};
