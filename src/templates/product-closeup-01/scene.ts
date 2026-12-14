// product-closeup-01: 15 s craft or product close-ups with a price. A light
// page in the brand's second colour, the close-ups in a rounded card that
// slides from one to the next, the product name under the card, one overlay at
// a time on the card (price tag, then phone), and a 3-second end card.
//
// Taste rule: one transition family (slide-left), two text animations
// (fade-up, scale-bounce for the price), overlays never overlap.

import type { DrawContext } from '../../engine/context';
import type { Rect } from '../../engine/safe-zones';
import { FRAME_HEIGHT, FRAME_WIDTH } from '../../engine/scene';
import type { Measure } from '../../engine/text/layout';
import { progress } from '../../engine/tween';
import { drawTransition } from '../../motion/transitions';
import { parseManifest, type Manifest } from '../manifest';
import type { TemplateInputs, TemplateScene } from '../types';
import {
  clipWindows,
  drawBlock,
  drawClipInto,
  drawLogo,
  drawPillBox,
  drawSequence,
  fitSpec,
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
  if (!r.ok) throw new Error(`product-closeup-01 manifest is invalid:\n${r.error}`);
  return r.manifest;
}

export const manifest = load();
const SPECS = { headline: fitSpec(manifest, 'headline'), price: fitSpec(manifest, 'price'), phone: fitSpec(manifest, 'phone') };
const DURATION = manifest.format.duration;
export const END_CARD_S = 3;
export const CLIPS_END = DURATION - END_CARD_S;
const INK = '#1f1f1f';

export const TASTE: TasteDeclaration = {
  transitions: [manifest.transition.id],
  textAnimations: ['fade-up', 'scale-bounce'],
  overlays: (): OverlayWindow[] => [
    { id: 'price', inS: 1.5, outS: 7.5 },
    { id: 'phone', inS: 8, outS: CLIPS_END - 0.3 },
  ],
};

/** The photo card: full safe width, 720 px tall, at the top of the safe zone. */
export const CARD: Rect = { x: SAFE.x, y: SAFE.y, width: SAFE.width, height: 720 };
const CARD_RADIUS = 36;

export interface ProductText {
  headline?: string | undefined;
  price?: string | undefined;
  phone?: string | undefined;
}

export interface ProductLayout {
  card: Rect | null;
  headline: TextBlock | null;
  price: Pill | null;
  phone: Pill | null;
  logoBox: Rect | null;
}

export function clipLayout(text: ProductText, measure: Measure): ProductLayout {
  return {
    card: CARD,
    headline: textBlock(text.headline, SPECS.headline, measure, SAFE_CX, CARD.y + CARD.height + 28),
    price: pill(text.price, SPECS.price, measure, SAFE_CX, CARD.y + CARD.height - 170, 40, 16),
    phone: pill(text.phone, SPECS.phone, measure, SAFE_CX, CARD.y + CARD.height - 150, 44, 20, 520),
    logoBox: null,
  };
}

export const LOGO_SIZE = 220;

export function endLayout(text: ProductText, measure: Measure, hasLogo: boolean): ProductLayout {
  const logoBox = hasLogo ? { x: SAFE_CX - LOGO_SIZE / 2, y: SAFE.y + 20, width: LOGO_SIZE, height: LOGO_SIZE } : null;
  const top = logoBox ? logoBox.y + logoBox.height + 36 : SAFE.y + 100;
  const headline = textBlock(text.headline, SPECS.headline, measure, SAFE_CX, top);
  const afterHeadline = headline ? headline.rect.y + headline.rect.height + 32 : top;
  return {
    card: null,
    logoBox,
    headline,
    price: pill(text.price, SPECS.price, measure, SAFE_CX, afterHeadline, 40, 16),
    phone: pill(text.phone, SPECS.phone, measure, SAFE_CX, SAFE.y + SAFE.height - 124, 44, 20, 520),
  };
}

export function layoutRects(l: ProductLayout): Rect[] {
  return rectsOf(l.card, l.logoBox, l.headline, l.price, l.phone);
}

function textOf(inputs: TemplateInputs): ProductText {
  return { headline: inputs.text['headline'], price: inputs.text['price'], phone: inputs.text['phone'] };
}

function drawPage(ctx: DrawContext, inputs: TemplateInputs): void {
  ctx.fillStyle = inputs.theme.secondary ?? '#f6efe6';
  ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = inputs.theme.primary;
  ctx.beginPath();
  ctx.arc(FRAME_WIDTH, FRAME_HEIGHT * 0.78, 520, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCard(ctx: DrawContext, t: number, inputs: TemplateInputs): void {
  const clips = placeClips(manifest, inputs, 0, CLIPS_END);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(CARD.x, CARD.y, CARD.width, CARD.height, CARD_RADIUS);
  ctx.clip();
  ctx.fillStyle = inputs.theme.primary;
  ctx.fillRect(CARD.x, CARD.y, CARD.width, CARD.height);
  // The transition moves whole frames, so each close-up is drawn into a card-sized
  // layer at the card's place; the clip path keeps it inside the card.
  drawSequence(ctx, clips, t, inputs, (clip) => drawClipInto(ctx, clip, t, inputs, CARD, 'zoom-in'));
  ctx.restore();
}

function drawClips(ctx: DrawContext, t: number, inputs: TemplateInputs, text: ProductText, measure: Measure): void {
  const family = inputs.theme.font;
  drawPage(ctx, inputs);
  drawCard(ctx, t, inputs);
  const l = clipLayout(text, measure);
  if (l.headline) drawBlock(ctx, l.headline, family, INK, 'fade-up', progress(t, 0.3, 0.6));
  const [priceW, phoneW] = TASTE.overlays(DURATION);
  if (l.price && priceW) {
    const pr = l.price;
    withFade(ctx, t, priceW.inS, priceW.outS, (p) => {
      drawPillBox(ctx, pr, inputs.theme.primary);
      drawBlock(ctx, pr, family, '#ffffff', 'scale-bounce', p);
    });
  }
  if (l.phone && phoneW) {
    const ph = l.phone;
    withFade(ctx, t, phoneW.inS, phoneW.outS, (p) => {
      drawPillBox(ctx, ph, '#ffffff');
      drawBlock(ctx, ph, family, INK, 'fade-up', p);
    });
  }
}

function drawEnd(ctx: DrawContext, t: number, inputs: TemplateInputs, text: ProductText, measure: Measure): void {
  const family = inputs.theme.font;
  const local = Math.max(0, t - CLIPS_END);
  drawPage(ctx, inputs);
  const l = endLayout(text, measure, inputs.media['logo'] !== undefined);
  const logo = inputs.media['logo'];
  if (logo && l.logoBox) {
    const box = l.logoBox;
    withFade(ctx, local, 0, Infinity, () => drawLogo(ctx, logo, box));
  }
  if (l.headline) drawBlock(ctx, l.headline, family, INK, 'fade-up', progress(local, 0.2, 0.6));
  if (l.price) {
    const pr = l.price;
    withFade(ctx, local, 0.4, Infinity, (p) => {
      drawPillBox(ctx, pr, inputs.theme.primary);
      drawBlock(ctx, pr, family, '#ffffff', 'scale-bounce', p);
    });
  }
  if (l.phone) {
    const ph = l.phone;
    withFade(ctx, local, 0.7, Infinity, (p) => {
      drawPillBox(ctx, ph, INK);
      drawBlock(ctx, ph, family, '#ffffff', 'fade-up', p);
    });
  }
}

function render(ctx: DrawContext, t: number, inputs: TemplateInputs): void {
  ctx.save();
  const measure = measureWith(ctx, 700, inputs.theme.font);
  const text = textOf(inputs);
  const d = inputs.transition.duration;
  if (t < CLIPS_END - d) drawClips(ctx, t, inputs, text, measure);
  else if (t >= CLIPS_END) drawEnd(ctx, t, inputs, text, measure);
  else drawTransition(ctx, inputs.transition.id, progress(t, CLIPS_END - d, d), () => drawClips(ctx, t, inputs, text, measure), () => drawEnd(ctx, t, inputs, text, measure));
  ctx.restore();
}

export const scene: TemplateScene = {
  id: 'product-closeup-01',
  render,
  clipWindows: (inputs) => clipWindows(placeClips(manifest, inputs, 0, CLIPS_END)),
};
