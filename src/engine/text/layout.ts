// Text layout: word wrapping and shrink-to-fit that never assume Latin.
// Moved here from spikes/s4-text (the spike re-exports it). Pure functions: text
// width comes from an injected `measure`, so Vitest can test them without a canvas.

/** Width in pixels of `text` drawn at `fontPx`. */
export type Measure = (text: string, fontPx: number) => number;

export const ELLIPSIS = '…';

/** Ethiopic wordspace (፡). Older texts use it between words instead of a space. */
const ETHIOPIC_WORDSPACE = '፡';

export function segmenterSupports(locale: string): boolean {
  return typeof Intl.Segmenter === 'function' && Intl.Segmenter.supportedLocalesOf([locale]).length > 0;
}

/** Splits into grapheme clusters (what a reader sees as one character). */
export function graphemes(text: string, locale = 'am'): string[] {
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  }
  return Array.from(text); // code points; fine for Ethiopic syllables, rough for combining marks
}

export interface Units {
  /** Pieces that must stay together on one line, each ending where a break is allowed. */
  units: string[];
  usedSegmenter: boolean;
}

/**
 * Splits text into wrap units: a word plus whatever follows it up to the next word
 * (punctuation such as ። or ፤, then spaces). A line may break only between units, so
 * punctuation never starts a line. A break is allowed after whitespace or after ፡.
 */
export function wrapUnits(text: string, locale = 'am'): Units {
  const usedSegmenter = segmenterSupports(locale);
  const pieces: Array<{ text: string; isWord: boolean }> = usedSegmenter
    ? Array.from(new Intl.Segmenter(locale, { granularity: 'word' }).segment(text), (s) => ({
        text: s.segment,
        isWord: s.isWordLike === true,
      }))
    : text.split(/(\s+)/).filter((p) => p.length > 0).map((p) => ({ text: p, isWord: !/^\s+$/.test(p) }));

  const units: string[] = [];
  let current = '';
  for (const piece of pieces) {
    const canBreakBefore = current.length > 0 && (/\s$/.test(current) || current.endsWith(ETHIOPIC_WORDSPACE));
    if (piece.isWord && canBreakBefore) {
      units.push(current);
      current = '';
    }
    current += piece.text;
  }
  if (current.length > 0) units.push(current);
  return { units, usedSegmenter };
}

export interface WrapResult {
  lines: string[];
  /** Words wider than the box that had to be split between graphemes. */
  brokenWords: string[];
  usedSegmenter: boolean;
}

/** Greedy word wrap. A word wider than the box is split at grapheme boundaries and reported. */
export function wrapText(text: string, maxWidth: number, fontPx: number, measure: Measure, locale = 'am'): WrapResult {
  const { units, usedSegmenter } = wrapUnits(text, locale);
  const lines: string[] = [];
  const brokenWords: string[] = [];
  const fits = (s: string): boolean => measure(s.trimEnd(), fontPx) <= maxWidth;
  let line = '';

  const pushLongUnit = (unit: string): void => {
    brokenWords.push(unit.trim());
    let piece = '';
    for (const g of graphemes(unit, locale)) {
      if (piece.length > 0 && !fits(piece + g)) {
        lines.push(piece.trimEnd());
        piece = '';
      }
      piece += g;
    }
    line = piece;
  };

  for (const unit of units) {
    if (fits(line + unit)) {
      line += unit;
      continue;
    }
    if (line.trim().length > 0) lines.push(line.trimEnd());
    line = '';
    if (fits(unit)) line = unit;
    else pushLongUnit(unit);
  }
  if (line.trim().length > 0) lines.push(line.trimEnd());
  return { lines, brokenWords, usedSegmenter };
}

export interface FitLineResult {
  text: string;
  fontPx: number;
  width: number;
  shrunk: boolean;
  truncated: boolean;
}

/** One line: shrink from startPx until it fits, down to minPx; past that, cut at a grapheme and add "…". */
export function fitSingleLine(text: string, maxWidth: number, startPx: number, minPx: number, measure: Measure): FitLineResult {
  const startWidth = measure(text, startPx);
  if (startWidth <= maxWidth) return { text, fontPx: startPx, width: startWidth, shrunk: false, truncated: false };

  let px = Math.max(minPx, Math.min(startPx, Math.floor((startPx * maxWidth) / startWidth)));
  while (px > minPx && measure(text, px) > maxWidth) px--;
  const width = measure(text, px);
  if (width <= maxWidth) return { text, fontPx: px, width, shrunk: true, truncated: false };

  const gs = graphemes(text);
  let keep = gs.length;
  while (keep > 0 && measure(gs.slice(0, keep).join('').trimEnd() + ELLIPSIS, minPx) > maxWidth) keep--;
  const cut = gs.slice(0, keep).join('').trimEnd() + ELLIPSIS;
  return { text: cut, fontPx: minPx, width: measure(cut, minPx), shrunk: true, truncated: true };
}

export interface FitBlockResult {
  lines: string[];
  fontPx: number;
  shrunk: boolean;
  truncated: boolean;
  brokenWords: string[];
}

/**
 * Wrapped text with at most maxLines lines: shrink until it fits; at minPx, keep
 * maxLines lines and end the last one with "…". Used for captions (2 lines max).
 */
export function fitBlock(
  text: string,
  maxWidth: number,
  maxLines: number,
  startPx: number,
  minPx: number,
  measure: Measure,
): FitBlockResult {
  for (let px = startPx; px >= minPx; px -= 2) {
    const r = wrapText(text, maxWidth, px, measure);
    if (r.lines.length <= maxLines) {
      return { lines: r.lines, fontPx: px, shrunk: px < startPx, truncated: false, brokenWords: r.brokenWords };
    }
  }
  const r = wrapText(text, maxWidth, minPx, measure);
  const lines = r.lines.slice(0, maxLines);
  const lastIndex = lines.length - 1;
  // Either the line plus "…" fits, or fitSingleLine cuts it and ends it with "…" itself.
  lines[lastIndex] = fitSingleLine(`${lines[lastIndex] ?? ''}${ELLIPSIS}`, maxWidth, minPx, minPx, measure).text;
  return { lines, fontPx: minPx, shrunk: true, truncated: true, brokenWords: r.brokenWords };
}

/** Repeats `base` (joined by a space) until it has at least `minGraphemes` graphemes. */
export function repeatToLength(base: string, minGraphemes: number): string {
  let text = base;
  while (graphemes(text).length < minGraphemes) text = `${text} ${base}`;
  return text;
}
