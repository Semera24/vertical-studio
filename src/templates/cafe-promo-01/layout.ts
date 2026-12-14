// Where every element of cafe-promo-01 goes. Pure: measured text in, rectangles
// and lines out, so tests can check that everything stays in the safe zone.

import { DEFAULT_SAFE_ZONE, safeRect, type Rect } from '../../engine/safe-zones';
import type { Measure } from '../../engine/text/layout';
import { fitText, type TextFit, type TextFitSpec } from '../../engine/text/fit';

export const LINE_HEIGHT = 1.2;

/** Safe rectangle used by this template: the "universal" preset (fits TikTok, Reels and Shorts). */
export const SAFE: Rect = safeRect(DEFAULT_SAFE_ZONE);
export const SAFE_CENTRE_X = SAFE.x + SAFE.width / 2;

export interface TextBlock {
  fit: TextFit;
  /** Ink box of the whole block (lines x line height), for checks and backgrounds. */
  rect: Rect;
  /** Baseline-free: each line is drawn with textBaseline 'middle' at these y values. */
  lineYs: number[];
  /** Widest measured line at fit.fontPx. */
  width: number;
}

export interface PillBlock extends TextBlock {
  /** Background box around the text. */
  box: Rect;
}

export interface CafeLayout {
  headline: TextBlock | null;
  price: PillBlock | null;
  phone: PillBlock | null;
  /** Logo box on the end card, or null when there is no logo. */
  logoBox: Rect | null;
}

export interface CafeFitSpecs {
  headline: TextFitSpec;
  price: TextFitSpec;
  phone: TextFitSpec;
}

export interface CafeText {
  headline?: string | undefined;
  price?: string | undefined;
  phone?: string | undefined;
}

function block(text: string | undefined, spec: TextFitSpec, measure: Measure, centreX: number, top: number): TextBlock | null {
  if (!text || text.trim().length === 0) return null;
  const fit = fitText(text, spec, measure);
  if (fit.lines.length === 0) return null;
  const lh = fit.fontPx * LINE_HEIGHT;
  const width = Math.max(...fit.lines.map((l) => measure(l, fit.fontPx)));
  const lineYs = fit.lines.map((_, i) => top + lh * (i + 0.5));
  return { fit, rect: { x: centreX - width / 2, y: top, width, height: lh * fit.lines.length }, lineYs, width };
}

function pill(text: string | undefined, spec: TextFitSpec, measure: Measure, centreX: number, top: number, padX: number, padY: number, minWidth = 0): PillBlock | null {
  const b = block(text, spec, measure, centreX, top + padY);
  if (!b) return null;
  const width = Math.max(minWidth, b.width + 2 * padX);
  return { ...b, box: { x: centreX - width / 2, y: top, width, height: b.rect.height + 2 * padY } };
}

/** Positions while the clips play (headline at the top, pills lower down). */
export function clipLayout(text: CafeText, specs: CafeFitSpecs, measure: Measure): CafeLayout {
  return {
    headline: block(text.headline, specs.headline, measure, SAFE_CENTRE_X, SAFE.y + 24),
    price: pill(text.price, specs.price, measure, SAFE_CENTRE_X, SAFE.y + SAFE.height - 400, 40, 16),
    phone: pill(text.phone, specs.phone, measure, SAFE_CENTRE_X, SAFE.y + SAFE.height - 140, 48, 22, 600),
    logoBox: null,
  };
}

export const LOGO_SIZE = 240;

/** Positions on the end card: logo, headline, price and phone stacked and centred. */
export function endCardLayout(text: CafeText, specs: CafeFitSpecs, measure: Measure, hasLogo: boolean): CafeLayout {
  const logoBox = hasLogo ? { x: SAFE_CENTRE_X - LOGO_SIZE / 2, y: SAFE.y + 24, width: LOGO_SIZE, height: LOGO_SIZE } : null;
  const headlineTop = logoBox ? logoBox.y + logoBox.height + 40 : SAFE.y + 160;
  const headline = block(text.headline, specs.headline, measure, SAFE_CENTRE_X, headlineTop);
  const afterHeadline = headline ? headline.rect.y + headline.rect.height + 40 : headlineTop;
  return {
    logoBox,
    headline,
    price: pill(text.price, specs.price, measure, SAFE_CENTRE_X, afterHeadline, 40, 16),
    phone: pill(text.phone, specs.phone, measure, SAFE_CENTRE_X, SAFE.y + SAFE.height - 140, 48, 22, 600),
  };
}

/** Every drawn rectangle of a layout (for safe-zone checks). */
export function layoutRects(layout: CafeLayout): Rect[] {
  const rects: Rect[] = [];
  if (layout.logoBox) rects.push(layout.logoBox);
  if (layout.headline) rects.push(layout.headline.rect);
  if (layout.price) rects.push(layout.price.box);
  if (layout.phone) rects.push(layout.phone.box);
  return rects;
}
