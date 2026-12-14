// event-recap-01: a wedding or graduation recap made of many short clips.
// Length follows the clips: 6 s (title + end card) + 2.5 s per clip, between
// 30 and 45 s (manifest `format.variable`, src/templates/duration.ts).
// 0–3 s title card (names word by word, date), then the clips with quick
// crossfades, a names pill over the first clips, and a 3 s closing card with the
// studio logo and phone. The clips are chosen by the documented rule in
// src/templates/selection.ts when the operator uses "Auto-fill".
//
// Taste rule: one transition family (crossfade), two text animations
// (word-pop for the names, fade-up for the rest), one overlay (names pill).

import type { DrawContext } from '../../engine/context';
import type { Rect } from '../../engine/safe-zones';
import { FRAME_HEIGHT } from '../../engine/scene';
import type { Measure } from '../../engine/text/layout';
import { progress } from '../../engine/tween';
import { drawTransition } from '../../motion/transitions';
import { effectiveDurationS } from '../duration';
import { parseManifest, type Manifest } from '../manifest';
import type { TemplateInputs, TemplateScene } from '../types';
import {
  clipWindows,
  drawBlock,
  drawBrandBackground,
  drawClipInto,
  drawLogo,
  drawPillBox,
  drawScrim,
  drawSequence,
  fitSpec,
  FULL_FRAME,
  measureWith,
  pill,
  placeClips,
  rectsOf,
  SAFE,
  SAFE_CX,
  textBlock,
  withFade,
  type OverlayWindow,
  type Pill,
  type TasteDeclaration,
  type TextBlock,
} from '../shared/toolkit';
import manifestJson from './manifest.json';

function load(): Manifest {
  const r = parseManifest(manifestJson);
  if (!r.ok) throw new Error(`event-recap-01 manifest is invalid:\n${r.error}`);
  return r.manifest;
}

export const manifest = load();
const SPECS = { headline: fitSpec(manifest, 'headline'), date: fitSpec(manifest, 'date'), closing: fitSpec(manifest, 'closing'), phone: fitSpec(manifest, 'phone') };
export const TITLE_S = 3;
export const END_S = 3;

/** Length of the recap for these inputs (same rule as the editor and the export). */
export function recapDuration(inputs: TemplateInputs): number {
  const filled = manifest.slots.filter((s) => s.type === 'media' && inputs.media[s.key] !== undefined).length;
  return effectiveDurationS(manifest, filled);
}

export const TASTE: TasteDeclaration = {
  transitions: [manifest.transition.id],
  textAnimations: ['word-pop', 'fade-up'],
  overlays: (durationS: number): OverlayWindow[] => [{ id: 'names', inS: TITLE_S + 0.5, outS: Math.min(TITLE_S + 6, durationS - END_S - 0.3) }],
};

export interface RecapText {
  headline?: string | undefined;
  date?: string | undefined;
  closing?: string | undefined;
  phone?: string | undefined;
}

export interface RecapLayout {
  headline: TextBlock | null;
  date: TextBlock | null;
  names: Pill | null;
  closing: TextBlock | null;
  phone: Pill | null;
  logoBox: Rect | null;
}

const EMPTY: RecapLayout = { headline: null, date: null, names: null, closing: null, phone: null, logoBox: null };

export function titleLayout(text: RecapText, measure: Measure): RecapLayout {
  const headline = textBlock(text.headline, SPECS.headline, measure, SAFE_CX, SAFE.y + 260);
  const dateTop = headline ? headline.rect.y + headline.rect.height + 36 : SAFE.y + 300;
  return { ...EMPTY, headline, date: textBlock(text.date, SPECS.date, measure, SAFE_CX, dateTop) };
}

/** The names pill over the clips, at the bottom of the safe zone. */
export function clipLayout(text: RecapText, measure: Measure): RecapLayout {
  const smaller = { ...SPECS.headline, maxLines: 1, maxPx: 60, minPx: 32 };
  return { ...EMPTY, names: pill(text.headline, smaller, measure, SAFE_CX, SAFE.y + SAFE.height - 130, 44, 20) };
}

export const LOGO_SIZE = 200;

export function endLayout(text: RecapText, measure: Measure, hasLogo: boolean): RecapLayout {
  const closing = textBlock(text.closing, SPECS.closing, measure, SAFE_CX, SAFE.y + 60);
  const afterClosing = closing ? closing.rect.y + closing.rect.height + 48 : SAFE.y + 120;
  const logoBox = hasLogo ? { x: SAFE_CX - LOGO_SIZE / 2, y: afterClosing, width: LOGO_SIZE, height: LOGO_SIZE } : null;
  return { ...EMPTY, closing, logoBox, phone: pill(text.phone, SPECS.phone, measure, SAFE_CX, SAFE.y + SAFE.height - 124, 44, 20, 520) };
}

export function layoutRects(l: RecapLayout): Rect[] {
  return rectsOf(l.headline, l.date, l.names, l.closing, l.logoBox, l.phone);
}

function textOf(inputs: TemplateInputs): RecapText {
  return { headline: inputs.text['headline'], date: inputs.text['date'], closing: inputs.text['closing'], phone: inputs.text['phone'] };
}

function accent(inputs: TemplateInputs): string {
  return inputs.theme.secondary ?? '#ffffff';
}

function drawTitle(ctx: DrawContext, t: number, inputs: TemplateInputs, text: RecapText, measure: Measure): void {
  drawBrandBackground(ctx, t, inputs.theme.primary, accent(inputs));
  const l = titleLayout(text, measure);
  if (l.headline) drawBlock(ctx, l.headline, inputs.theme.font, '#ffffff', 'word-pop', progress(t, 0.2, 1.0));
  if (l.date) drawBlock(ctx, l.date, inputs.theme.font, accent(inputs), 'fade-up', progress(t, 1.0, 0.6), 600);
}

function drawClips(ctx: DrawContext, t: number, inputs: TemplateInputs, text: RecapText, measure: Measure, durationS: number): void {
  const clips = placeClips(manifest, inputs, TITLE_S, durationS - END_S);
  const drew = drawSequence(ctx, clips, Math.max(t, TITLE_S), inputs, (clip) => drawClipInto(ctx, clip, t, inputs, FULL_FRAME, 'zoom-in'));
  if (!drew) drawBrandBackground(ctx, t, inputs.theme.primary, accent(inputs));
  const l = clipLayout(text, measure);
  const [names] = TASTE.overlays(durationS);
  if (l.names && names) {
    const p = l.names;
    drawScrim(ctx, FRAME_HEIGHT * 0.5, FRAME_HEIGHT * 0.7, 0.5);
    withFade(ctx, t, names.inS, names.outS, (pin) => {
      drawPillBox(ctx, p, 'rgba(0,0,0,0.55)');
      drawBlock(ctx, p, inputs.theme.font, '#ffffff', 'fade-up', pin);
    });
  }
}

function drawEnd(ctx: DrawContext, t: number, inputs: TemplateInputs, text: RecapText, measure: Measure, durationS: number): void {
  const local = Math.max(0, t - (durationS - END_S));
  drawBrandBackground(ctx, t, inputs.theme.primary, accent(inputs));
  const l = endLayout(text, measure, inputs.media['logo'] !== undefined);
  if (l.closing) drawBlock(ctx, l.closing, inputs.theme.font, '#ffffff', 'fade-up', progress(local, 0.1, 0.6));
  const logo = inputs.media['logo'];
  if (logo && l.logoBox) {
    const box = l.logoBox;
    withFade(ctx, local, 0.4, Infinity, () => drawLogo(ctx, logo, box));
  }
  if (l.phone) {
    const ph = l.phone;
    withFade(ctx, local, 0.7, Infinity, (p) => {
      drawPillBox(ctx, ph, '#ffffff');
      drawBlock(ctx, ph, inputs.theme.font, inputs.theme.primary, 'fade-up', p);
    });
  }
}

function render(ctx: DrawContext, t: number, inputs: TemplateInputs): void {
  ctx.save();
  const durationS = recapDuration(inputs);
  const measure = measureWith(ctx, 700, inputs.theme.font);
  const text = textOf(inputs);
  const d = inputs.transition.duration;
  const endStart = durationS - END_S;
  if (t < TITLE_S - d) drawTitle(ctx, t, inputs, text, measure);
  else if (t < TITLE_S) drawTransition(ctx, inputs.transition.id, progress(t, TITLE_S - d, d), () => drawTitle(ctx, t, inputs, text, measure), () => drawClips(ctx, t, inputs, text, measure, durationS));
  else if (t < endStart - d) drawClips(ctx, t, inputs, text, measure, durationS);
  else if (t < endStart) drawTransition(ctx, inputs.transition.id, progress(t, endStart - d, d), () => drawClips(ctx, t, inputs, text, measure, durationS), () => drawEnd(ctx, t, inputs, text, measure, durationS));
  else drawEnd(ctx, t, inputs, text, measure, durationS);
  ctx.restore();
}

export const scene: TemplateScene = {
  id: 'event-recap-01',
  render,
  clipWindows: (inputs) => clipWindows(placeClips(manifest, inputs, TITLE_S, recapDuration(inputs) - END_S)),
};
