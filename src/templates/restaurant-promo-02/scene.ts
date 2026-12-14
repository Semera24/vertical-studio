// restaurant-promo-02: 20 s dish promo. Up to three full-frame clips with a
// crossfade, the dish name at the bottom over a dark scrim, one overlay at a
// time (price badge, then phone pill), and a 3-second end card in the brand
// colour with the logo, the name and the phone. Empty clips: brand background.
//
// Taste rule: one transition family (crossfade), two text animations
// (slide-mask for the name, fade-up for everything else), overlays never overlap.

import type { DrawContext } from '../../engine/context';
import type { Rect } from '../../engine/safe-zones';
import { FRAME_HEIGHT } from '../../engine/scene';
import type { Measure } from '../../engine/text/layout';
import { progress } from '../../engine/tween';
import { drawTransition } from '../../motion/transitions';
import { parseManifest, type Manifest } from '../manifest';
import type { TemplateInputs, TemplateScene } from '../types';
import {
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
  clipWindows,
  rectsOf,
  SAFE,
  SAFE_CX,
  textBlock,
  textBlockAbove,
  withFade,
  type OverlayWindow,
  type Pill,
  type TasteDeclaration,
  type TextBlock,
} from '../shared/toolkit';
import manifestJson from './manifest.json';

function load(): Manifest {
  const r = parseManifest(manifestJson);
  if (!r.ok) throw new Error(`restaurant-promo-02 manifest is invalid:\n${r.error}`);
  return r.manifest;
}

export const manifest = load();
const SPECS = { headline: fitSpec(manifest, 'headline'), price: fitSpec(manifest, 'price'), phone: fitSpec(manifest, 'phone') };

const DURATION = manifest.format.duration;
export const END_CARD_S = 3;
export const CLIPS_END = DURATION - END_CARD_S;

export const TASTE: TasteDeclaration = {
  transitions: [manifest.transition.id],
  textAnimations: ['slide-mask', 'fade-up'],
  overlays: (): OverlayWindow[] => [
    { id: 'price', inS: 4, outS: 9 },
    { id: 'phone', inS: 10, outS: CLIPS_END - 0.3 },
  ],
};

export interface RestaurantText {
  headline?: string | undefined;
  price?: string | undefined;
  phone?: string | undefined;
}

export interface RestaurantLayout {
  headline: TextBlock | null;
  price: Pill | null;
  phone: Pill | null;
  logoBox: Rect | null;
}

/** While clips play: name at the bottom of the safe zone, overlays near its top. */
export function clipLayout(text: RestaurantText, measure: Measure): RestaurantLayout {
  return {
    headline: textBlockAbove(text.headline, SPECS.headline, measure, SAFE_CX, SAFE.y + SAFE.height - 20),
    price: pill(text.price, SPECS.price, measure, SAFE_CX, SAFE.y + 40, 40, 18),
    phone: pill(text.phone, SPECS.phone, measure, SAFE_CX, SAFE.y + 40, 44, 20, 560),
    logoBox: null,
  };
}

export const LOGO_SIZE = 240;

export function endLayout(text: RestaurantText, measure: Measure, hasLogo: boolean): RestaurantLayout {
  const logoBox = hasLogo ? { x: SAFE_CX - LOGO_SIZE / 2, y: SAFE.y + 20, width: LOGO_SIZE, height: LOGO_SIZE } : null;
  const top = logoBox ? logoBox.y + logoBox.height + 40 : SAFE.y + 120;
  return {
    logoBox,
    headline: textBlock(text.headline, SPECS.headline, measure, SAFE_CX, top),
    price: null,
    phone: pill(text.phone, SPECS.phone, measure, SAFE_CX, SAFE.y + SAFE.height - 130, 44, 20, 560),
  };
}

export function layoutRects(l: RestaurantLayout): Rect[] {
  return rectsOf(l.logoBox, l.headline, l.price, l.phone);
}

function textOf(inputs: TemplateInputs): RestaurantText {
  return { headline: inputs.text['headline'], price: inputs.text['price'], phone: inputs.text['phone'] };
}

function drawEnd(ctx: DrawContext, t: number, inputs: TemplateInputs, text: RestaurantText, measure: Measure): void {
  const family = inputs.theme.font;
  const local = Math.max(0, t - CLIPS_END);
  drawBrandBackground(ctx, t, inputs.theme.primary, inputs.theme.secondary ?? '#ffffff');
  const l = endLayout(text, measure, inputs.media['logo'] !== undefined);
  const logo = inputs.media['logo'];
  if (logo && l.logoBox) {
    const box = l.logoBox;
    withFade(ctx, local, 0, Infinity, () => drawLogo(ctx, logo, box));
  }
  if (l.headline) drawBlock(ctx, l.headline, family, '#ffffff', 'fade-up', progress(local, 0.2, 0.6));
  if (l.phone) {
    const ph = l.phone;
    withFade(ctx, local, 0.5, Infinity, (p) => {
      drawPillBox(ctx, ph, '#ffffff');
      drawBlock(ctx, ph, family, inputs.theme.primary, 'fade-up', p);
    });
  }
}

function drawClips(ctx: DrawContext, t: number, inputs: TemplateInputs, text: RestaurantText, measure: Measure): void {
  const family = inputs.theme.font;
  const clips = placeClips(manifest, inputs, 0, CLIPS_END);
  const drew = drawSequence(ctx, clips, t, inputs, (clip) => drawClipInto(ctx, clip, t, inputs, FULL_FRAME, 'zoom-in'));
  if (!drew) drawBrandBackground(ctx, t, inputs.theme.primary, inputs.theme.secondary ?? '#ffffff');
  drawScrim(ctx, FRAME_HEIGHT * 0.45, FRAME_HEIGHT * 0.75, 0.75);

  const l = clipLayout(text, measure);
  if (l.headline) drawBlock(ctx, l.headline, family, '#ffffff', 'slide-mask', progress(t, 0.3, 0.6));
  const [priceW, phoneW] = TASTE.overlays(DURATION);
  if (l.price && priceW) {
    const pr = l.price;
    withFade(ctx, t, priceW.inS, priceW.outS, (p) => {
      drawPillBox(ctx, pr, inputs.theme.primary);
      drawBlock(ctx, pr, family, '#ffffff', 'fade-up', p);
    });
  }
  if (l.phone && phoneW) {
    const ph = l.phone;
    withFade(ctx, t, phoneW.inS, phoneW.outS, (p) => {
      drawPillBox(ctx, ph, '#ffffff');
      drawBlock(ctx, ph, family, inputs.theme.primary, 'fade-up', p);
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
  // The same transition family carries the last clip into the end card.
  else drawTransition(ctx, inputs.transition.id, progress(t, CLIPS_END - d, d), () => drawClips(ctx, t, inputs, text, measure), () => drawEnd(ctx, t, inputs, text, measure));
  ctx.restore();
}

export const scene: TemplateScene = {
  id: 'restaurant-promo-02',
  render,
  clipWindows: (inputs) => clipWindows(placeClips(manifest, inputs, 0, CLIPS_END)),
};
