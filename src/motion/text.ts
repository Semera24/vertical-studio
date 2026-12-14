// Text-in animations as pure functions of progress. Each splits the text into
// units (whole line, words, or graphemes) and gives every unit a state.

import type { DrawContext } from '../engine/context';
import { easeOutBack, easeOutCubic } from '../engine/easing';
import { progress as tprogress } from '../engine/tween';
import { graphemes, wrapUnits, type Measure } from '../engine/text/layout';

export const TEXT_ANIM_IDS = ['fade-up', 'typewriter', 'word-pop', 'slide-mask', 'scale-bounce'] as const;
export type TextAnimId = (typeof TEXT_ANIM_IDS)[number];

export const TEXT_ANIMS: ReadonlyArray<{ id: TextAnimId; label: string; defaultDuration: number }> = [
  { id: 'fade-up', label: 'Fade up', defaultDuration: 0.5 },
  { id: 'typewriter', label: 'Typewriter', defaultDuration: 1.0 },
  { id: 'word-pop', label: 'Word-by-word pop', defaultDuration: 0.8 },
  { id: 'slide-mask', label: 'Slide mask', defaultDuration: 0.5 },
  { id: 'scale-bounce', label: 'Scale bounce', defaultDuration: 0.5 },
];

export interface UnitState {
  alpha: number;
  /** Vertical offset in em (multiples of the font size). */
  dy: number;
  /** Scale around the unit's centre. */
  scale: number;
}

const clamp01 = (p: number): number => (p <= 0 ? 0 : p >= 1 ? 1 : p);

/** How the animation splits a line: typewriter by grapheme, word-pop by word, others whole. */
export function textUnits(id: TextAnimId, text: string): string[] {
  if (text.length === 0) return [];
  if (id === 'typewriter') return graphemes(text);
  if (id === 'word-pop') return wrapUnits(text).units;
  return [text];
}

/** Share of the animation each word of word-pop takes; the starts are spread over the rest. */
const POP_WINDOW = 0.4;

export function unitStates(id: TextAnimId, progress: number, unitCount: number): UnitState[] {
  const p = clamp01(progress);
  const out: UnitState[] = [];
  for (let i = 0; i < unitCount; i++) {
    switch (id) {
      case 'fade-up': {
        const e = easeOutCubic(p);
        out.push({ alpha: e, dy: 0.5 * (1 - e), scale: 1 });
        break;
      }
      case 'typewriter': {
        // Unit i appears once p passes i / n; all are shown at p = 1.
        const shown = p >= 1 || p * unitCount > i;
        out.push({ alpha: shown ? 1 : 0, dy: 0, scale: 1 });
        break;
      }
      case 'word-pop': {
        const start = unitCount > 1 ? (i * (1 - POP_WINDOW)) / (unitCount - 1) : 0;
        const local = tprogress(p, start, POP_WINDOW);
        out.push({ alpha: clamp01(local * 3), dy: 0, scale: local <= 0 ? 0.5 : 0.5 + 0.5 * easeOutBack(local) });
        break;
      }
      case 'slide-mask': {
        const e = easeOutCubic(p);
        out.push({ alpha: p > 0 ? 1 : 0, dy: 1.2 * (1 - e), scale: 1 });
        break;
      }
      case 'scale-bounce':
        out.push({ alpha: clamp01(p * 4), dy: 0, scale: easeOutBack(p) });
        break;
    }
  }
  return out;
}

/**
 * Draws one line of text centred at (cx, cy) with the animation at progress p.
 * `font(px)` gives the CSS font string; the colour and shadow are taken from
 * the context as set by the caller.
 */
export function drawTextIn(
  ctx: DrawContext,
  id: TextAnimId,
  progress: number,
  line: string,
  cx: number,
  cy: number,
  fontPx: number,
  font: (px: number) => string,
): void {
  const units = textUnits(id, line);
  if (units.length === 0) return;
  const states = unitStates(id, progress, units.length);
  ctx.save();
  ctx.font = font(fontPx);
  const measure: Measure = (t) => ctx.measureText(t).width;
  const total = measure(line, fontPx);
  const left = cx - total / 2;
  if (id === 'slide-mask') {
    ctx.beginPath();
    ctx.rect(left - fontPx, cy - fontPx * 0.7, total + 2 * fontPx, fontPx * 1.4);
    ctx.clip();
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let prefix = '';
  units.forEach((unit, i) => {
    const s = states[i];
    const x = left + measure(prefix, fontPx);
    prefix += unit;
    if (!s || s.alpha <= 0 || s.scale <= 0) return;
    const w = measure(unit.trimEnd(), fontPx);
    ctx.save();
    ctx.globalAlpha *= s.alpha;
    ctx.translate(x + w / 2, cy + s.dy * fontPx);
    if (s.scale !== 1) ctx.scale(s.scale, s.scale);
    ctx.fillText(unit, -w / 2, 0);
    ctx.restore();
  });
  ctx.restore();
}

export function isTextAnimId(value: string): value is TextAnimId {
  return (TEXT_ANIM_IDS as readonly string[]).includes(value);
}
