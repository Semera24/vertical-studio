import { describe, expect, it } from 'vitest';
import { fitText, type TextFitSpec } from '../src/engine/text/fit';
import type { Measure } from '../src/engine/text/layout';

// Decision 2026-12-15 (docs/questions.md #5): headlines shrink and never split a
// word; captions shrink to their minimum size, then may break between
// characters as a last resort.
const measure: Measure = (text, px) => text.length * px * 0.5;
const caption: TextFitSpec = { width: 400, maxLines: 2, maxPx: 68, minPx: 44, wordSplit: true, overflow: 'truncate' };
const headline: TextFitSpec = { ...caption, wordSplit: false };

describe('text fitting rules (Q12 decisions)', () => {
  it('a caption shrinks a long word instead of breaking it when a smaller size fits', () => {
    const fit = fitText('abcdefghijklmn', caption, measure); // 476 px at 68, 392 px at 56
    expect(fit.brokenWords).toEqual([]);
    expect(fit.lines).toEqual(['abcdefghijklmn']);
    expect(fit.fontPx).toBe(56);
  });

  it('a caption breaks a word only at the minimum size', () => {
    const word = 'x'.repeat(30); // 660 px even at 44
    const fit = fitText(`hi ${word}`, caption, measure);
    expect(fit.fontPx).toBe(caption.minPx);
    expect(fit.brokenWords.length).toBeGreaterThan(0);
    expect(fit.lines.length).toBeLessThanOrEqual(caption.maxLines);
    for (const line of fit.lines) expect(measure(line, fit.fontPx)).toBeLessThanOrEqual(caption.width);
  });

  it('a headline never splits a word, even one wider than the box at minimum size', () => {
    const word = 'x'.repeat(30);
    const fit = fitText(`hi ${word}`, headline, measure);
    expect(fit.brokenWords).toEqual([]);
    for (const line of fit.lines) {
      expect(measure(line, fit.fontPx)).toBeLessThanOrEqual(headline.width);
      // Each line is whole words (or a cut word ending in "…"), never a split piece.
      expect(line === 'hi' || line.endsWith('…') || line === word).toBe(true);
    }
  });

  it('caption text past the last line ends with an ellipsis at the minimum size', () => {
    const fit = fitText('word '.repeat(60), caption, measure);
    expect(fit.truncated).toBe(true);
    expect(fit.fontPx).toBe(caption.minPx);
    expect(fit.lines.at(-1)?.endsWith('…')).toBe(true);
  });
});
