// Caption styles (C3): plain, bold bottom, word highlight, boxed, karaoke.
// At most 2 lines, inside the safe zone and above the bottom UI zone. Long
// words may be split between characters (captions only; never headlines).

import type { DrawContext } from '../engine/context';
import { DEFAULT_SAFE_ZONE, safeRect, type Rect } from '../engine/safe-zones';
import { fitText, type TextFit } from '../engine/text/fit';
import { wrapUnits, type Measure } from '../engine/text/layout';
import type { CaptionStyleId } from '../templates/manifest';
import { cueAt, estimateWordTimes, MAX_LINES, wordIndexAt, type CaptionTrack, type Cue, type Word } from './model';

export interface CaptionStyle {
  id: CaptionStyleId;
  label: string;
  weight: 400 | 700;
  maxPx: number;
  minPx: number;
  colour: string;
  /** Outline around letters. */
  stroke: boolean;
  /** Dark box behind each line. */
  box: boolean;
  /** How words react to time. */
  mode: 'static' | 'word-highlight' | 'karaoke';
}

export const HIGHLIGHT = '#f5b301';

export const CAPTION_STYLE_LIST: readonly CaptionStyle[] = [
  { id: 'plain', label: 'Plain', weight: 400, maxPx: 60, minPx: 40, colour: '#ffffff', stroke: false, box: false, mode: 'static' },
  { id: 'bold-bottom', label: 'Bold bottom', weight: 700, maxPx: 68, minPx: 44, colour: '#ffffff', stroke: true, box: false, mode: 'static' },
  { id: 'word-highlight', label: 'Word highlight', weight: 700, maxPx: 68, minPx: 44, colour: '#ffffff', stroke: true, box: false, mode: 'word-highlight' },
  { id: 'boxed', label: 'Boxed', weight: 700, maxPx: 60, minPx: 40, colour: '#ffffff', stroke: false, box: true, mode: 'static' },
  { id: 'karaoke', label: 'Karaoke', weight: 700, maxPx: 68, minPx: 44, colour: '#ffffff', stroke: true, box: false, mode: 'karaoke' },
];

export function captionStyle(id: CaptionStyleId): CaptionStyle {
  const style = CAPTION_STYLE_LIST.find((s) => s.id === id);
  if (!style) throw new Error(`Unknown caption style ${id}`);
  return style;
}

/** The caption area: the universal safe zone's width minus padding, bottom-aligned above the bottom UI zone. */
const SAFE: Rect = safeRect(DEFAULT_SAFE_ZONE);
export const CAPTION_PAD_X = 40;
export const CAPTION_BOTTOM = SAFE.y + SAFE.height - 24;
export const CAPTION_WIDTH = SAFE.width - 2 * CAPTION_PAD_X;
export const CAPTION_CENTRE_X = SAFE.x + SAFE.width / 2;
export const LINE_HEIGHT = 1.25;
/** Extra room around each line for the box style and the outline. */
const BOX_PAD_X = 24;
const BOX_PAD_Y = 10;

export interface PlacedWord {
  /** Index into cueWords(cue). */
  wordIndex: number;
  text: string;
  x: number;
  width: number;
}

export interface CaptionLine {
  text: string;
  /** Middle of the line. */
  y: number;
  x: number;
  width: number;
  words: PlacedWord[];
}

export interface CaptionLayout {
  fit: TextFit;
  lines: CaptionLine[];
  /** Everything drawn, including boxes and outline room. */
  rect: Rect;
}

export function layoutCaption(text: string, style: CaptionStyle, measure: Measure): CaptionLayout | null {
  const fit = fitText(text, { width: CAPTION_WIDTH, maxLines: MAX_LINES, maxPx: style.maxPx, minPx: style.minPx, wordSplit: true, overflow: 'truncate' }, measure);
  if (fit.lines.length === 0) return null;
  const px = fit.fontPx;
  const lh = px * LINE_HEIGHT;
  const top = CAPTION_BOTTOM - BOX_PAD_Y - lh * fit.lines.length;
  let wordIndex = 0;
  const lines = fit.lines.map((line, i) => {
    const width = measure(line, px);
    const x = CAPTION_CENTRE_X - width / 2;
    let prefix = '';
    const words = wrapUnits(line).units.map((unit) => {
      const placed: PlacedWord = { wordIndex: wordIndex++, text: unit, x: x + measure(prefix, px), width: measure(unit.trimEnd(), px) };
      prefix += unit;
      return placed;
    });
    return { text: line, y: top + lh * (i + 0.5), x, width, words };
  });
  const widest = Math.max(...lines.map((l) => l.width));
  const rect = {
    x: CAPTION_CENTRE_X - widest / 2 - BOX_PAD_X,
    y: top - BOX_PAD_Y,
    width: widest + 2 * BOX_PAD_X,
    height: lh * lines.length + 2 * BOX_PAD_Y,
  };
  return { fit, lines, rect };
}

function fontString(weight: number, px: number, family: string): string {
  return `${weight} ${px}px "${family}", "Noto Sans Ethiopic", sans-serif`;
}

/**
 * Word timings that match the drawn words one to one. Provider words are used
 * only when they are the same words as the drawn ones (same count and same
 * text, ignoring spaces). Otherwise (a split long word, "…", or a provider
 * that tokenised differently) the times are estimated over the drawn words
 * themselves, so a highlight never lands on the wrong word.
 */
export function wordsForLayout(cue: Cue, layout: CaptionLayout): Word[] {
  const drawn = layout.lines.flatMap((l) => l.words.map((w) => w.text));
  const provider = cue.words ?? [];
  const same = provider.length === drawn.length && provider.every((w, i) => w.text.trim() === (drawn[i] ?? '').trim());
  return same ? provider : estimateWordTimes(drawn, cue.start, cue.end);
}

/** 0..1: how much of word i is spoken at t (karaoke fill). */
export function wordFill(word: Word, t: number): number {
  if (t <= word.start) return 0;
  if (t >= word.end || word.end <= word.start) return 1;
  return (t - word.start) / (word.end - word.start);
}

function drawWord(ctx: DrawContext, style: CaptionStyle, text: string, x: number, y: number, px: number, colour: string): void {
  if (style.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, px * 0.14);
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

/** Draws the caption showing at time t (if any). Returns its layout, for checks. */
export function drawCaptions(ctx: DrawContext, track: CaptionTrack, t: number, fontFamily: string, styleId: CaptionStyleId = track.style): CaptionLayout | null {
  const cue = cueAt(track, t);
  if (!cue) return null;
  const style = captionStyle(styleId);
  const measure: Measure = (text, px) => {
    ctx.font = fontString(style.weight, px, fontFamily);
    return ctx.measureText(text).width;
  };
  const layout = layoutCaption(cue.text, style, measure);
  if (!layout) return null;
  const px = layout.fit.fontPx;
  const words = wordsForLayout(cue, layout);
  const current = wordIndexAt(words, t);

  ctx.save();
  ctx.font = fontString(style.weight, px, fontFamily);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (!style.stroke && !style.box) {
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = px * 0.2;
  }
  for (const line of layout.lines) {
    if (style.box) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.beginPath();
      ctx.roundRect(line.x - BOX_PAD_X, line.y - (px * LINE_HEIGHT) / 2, line.width + 2 * BOX_PAD_X, px * LINE_HEIGHT, 12);
      ctx.fill();
    }
    for (const w of line.words) {
      const word = words[w.wordIndex];
      if (style.mode === 'word-highlight' && w.wordIndex === current) {
        // The spoken word in the highlight colour, popped up slightly.
        ctx.save();
        ctx.translate(w.x + w.width / 2, line.y);
        ctx.scale(1.08, 1.08);
        drawWord(ctx, style, w.text, -w.width / 2, 0, px, HIGHLIGHT);
        ctx.restore();
      } else if (style.mode === 'karaoke' && word) {
        const fill = wordFill(word, t);
        drawWord(ctx, style, w.text, w.x, line.y, px, 'rgba(255,255,255,0.6)');
        if (fill > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(w.x - 2, line.y - px, w.width * fill + 2, px * 2);
          ctx.clip();
          ctx.fillStyle = HIGHLIGHT;
          ctx.fillText(w.text, w.x, line.y);
          ctx.restore();
        }
      } else {
        drawWord(ctx, style, w.text, w.x, line.y, px, style.colour);
      }
    }
  }
  ctx.restore();
  return layout;
}
