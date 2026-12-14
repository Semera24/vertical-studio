// Fitting text into a slot's box: a measured width and a line count, not a
// character count.

import { ELLIPSIS, fitBlock, wrapText, wrapUnits, type Measure } from './layout';

export interface TextFitSpec {
  /** Box width in pixels. */
  width: number;
  maxLines: number;
  /** Font size to try first. */
  maxPx: number;
  /** Smallest normal font size. */
  minPx: number;
  /** May a word wider than the box be split between characters? Never for headlines. */
  wordSplit: boolean;
  /**
   * What to do when the text does not fit at minPx:
   * 'truncate' keeps maxLines lines and ends with "…";
   * 'shrink' keeps shrinking below minPx (down to ABSOLUTE_MIN_PX) so nothing is
   * lost — for phone numbers and prices.
   */
  overflow: 'truncate' | 'shrink';
}

export interface TextFit {
  lines: string[];
  fontPx: number;
  shrunk: boolean;
  truncated: boolean;
  /** Words split between characters (only when wordSplit is true). */
  brokenWords: string[];
}

export const ABSOLUTE_MIN_PX = 12;

const EMPTY = (spec: TextFitSpec): TextFit => ({ lines: [], fontPx: spec.maxPx, shrunk: false, truncated: false, brokenWords: [] });

/** Whole-word wrap at `px`, or null if it needs more lines or a word does not fit. */
function wholeWords(text: string, spec: TextFitSpec, px: number, measure: Measure): string[] | null {
  const r = wrapText(text, spec.width, px, measure);
  return r.brokenWords.length === 0 && r.lines.length <= spec.maxLines ? r.lines : null;
}

/** Drops whole words from the end of `line` until line + "…" fits. */
function endWithEllipsis(line: string, width: number, px: number, measure: Measure): string {
  const units = wrapUnits(line).units;
  while (units.length > 0) {
    const candidate = `${units.join('').trimEnd()}${ELLIPSIS}`;
    if (measure(candidate, px) <= width) return candidate;
    units.pop();
  }
  return ELLIPSIS;
}

export function fitText(text: string, spec: TextFitSpec, measure: Measure): TextFit {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length === 0) return EMPTY(spec);

  // 1. Normal range: shrink in 2 px steps, whole words only.
  for (let px = spec.maxPx; px >= spec.minPx; px -= 2) {
    const lines = wholeWords(clean, spec, px, measure);
    if (lines) return { lines, fontPx: px, shrunk: px < spec.maxPx, truncated: false, brokenWords: [] };
  }

  // Captions (wordSplit + truncate). Decision 2026-12-15 (docs/questions.md #5):
  // shrink to the minimum size first; only then may a word break between
  // characters, as a last resort, and text past the last line ends with "…".
  if (spec.wordSplit && spec.overflow === 'truncate') {
    return fitBlock(clean, spec.width, spec.maxLines, spec.minPx, spec.minPx, measure);
  }

  // 2. 'shrink': go below minPx, 1 px at a time, so no character is lost.
  if (spec.overflow === 'shrink') {
    for (let px = spec.minPx - 1; px >= ABSOLUTE_MIN_PX; px--) {
      const lines = wholeWords(clean, spec, px, measure);
      if (lines) return { lines, fontPx: px, shrunk: true, truncated: false, brokenWords: [] };
    }
  }

  // 3. Truncate at a word boundary. A single word wider than the box shrinks the
  //    font (never split), down to ABSOLUTE_MIN_PX.
  let px = spec.overflow === 'shrink' ? ABSOLUTE_MIN_PX : spec.minPx;
  const units = wrapUnits(clean).units;
  while (px > ABSOLUTE_MIN_PX && units.some((u) => measure(u.trim(), px) > spec.width)) px--;
  const wrapped = wrapText(clean, spec.width, px, measure);
  if (wrapped.brokenWords.length > 0 && spec.wordSplit) {
    return fitBlock(clean, spec.width, spec.maxLines, px, px, measure);
  }
  if (wrapped.brokenWords.length > 0) {
    // Still too wide at the absolute minimum: show the start of the first word plus "…".
    return { lines: [endWithEllipsis(clean, spec.width, px, measure)], fontPx: px, shrunk: true, truncated: true, brokenWords: [] };
  }
  if (wrapped.lines.length <= spec.maxLines) {
    return { lines: wrapped.lines, fontPx: px, shrunk: true, truncated: false, brokenWords: [] };
  }
  const lines = wrapped.lines.slice(0, spec.maxLines);
  const last = lines.length - 1;
  lines[last] = endWithEllipsis(`${lines[last] ?? ''}`, spec.width, px, measure);
  return { lines, fontPx: px, shrunk: true, truncated: true, brokenWords: [] };
}
