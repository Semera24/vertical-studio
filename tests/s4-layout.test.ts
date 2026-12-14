import { describe, expect, it } from 'vitest';
import {
  ELLIPSIS,
  fitBlock,
  fitSingleLine,
  graphemes,
  repeatToLength,
  wrapText,
  wrapUnits,
  type Measure,
} from '../spikes/s4-text/src/layout';

// Fake font: every grapheme is half the font size wide. Good enough to test the logic.
const measure: Measure = (text, px) => graphemes(text).length * px * 0.5;

const HEADLINE = 'የኢትዮጵያ ቡና መረጃ በአዲስ አበባ';
const PARAGRAPH = 'ቡና ከኢትዮጵያ የመጣ ታዋቂ መጠጥ ነው። በየቀኑ ጠዋት ትኩስ ቡና እናቀርባለን። ኑ እና ቀምሱት፤ ዋጋው ተመጣጣኝ ነው።';
const LONG = 'A'.repeat(200);

describe('wrapUnits', () => {
  it('keeps Ethiopic punctuation with the word before it', () => {
    const { units } = wrapUnits('መጠጥ ነው። በየቀኑ ቀምሱት፤ ዋጋው');
    expect(units).toEqual(['መጠጥ ', 'ነው። ', 'በየቀኑ ', 'ቀምሱት፤ ', 'ዋጋው']);
  });

  it('allows a break after the Ethiopic wordspace ፡', () => {
    expect(wrapUnits('ቡና፡ከኢትዮጵያ').units).toEqual(['ቡና፡', 'ከኢትዮጵያ']);
  });

  it('handles mixed Amharic, Latin and numbers', () => {
    expect(wrapUnits('Coffee 120 ETB ቡና').units).toEqual(['Coffee ', '120 ', 'ETB ', 'ቡና']);
  });
});

describe('wrapText', () => {
  it('wraps the Amharic paragraph without losing text and within the width', () => {
    const text = repeatToLength(PARAGRAPH, 200);
    const r = wrapText(text, 700, 44, measure);
    expect(r.lines.length).toBeGreaterThan(1);
    for (const line of r.lines) {
      expect(measure(line, 44)).toBeLessThanOrEqual(700);
      expect(line).not.toMatch(/^[።፤\s]/); // no line starts with punctuation or a space
    }
    expect(r.lines.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '));
    expect(r.brokenWords).toEqual([]);
  });

  it('is deterministic (same input, same line breaks)', () => {
    expect(wrapText(PARAGRAPH, 700, 44, measure)).toEqual(wrapText(PARAGRAPH, 700, 44, measure));
  });

  it('splits a word wider than the box at graphemes and reports it', () => {
    const word = 'ኢትዮጵያዊነት'.repeat(6);
    const r = wrapText(word, 300, 40, measure);
    expect(r.brokenWords).toEqual([word]);
    expect(r.lines.join('')).toBe(word);
    for (const line of r.lines) expect(measure(line, 40)).toBeLessThanOrEqual(300);
  });

  it('handles a 200-character string with no spaces', () => {
    const r = wrapText(LONG, 700, 40, measure);
    expect(r.lines.join('')).toBe(LONG);
    expect(r.brokenWords).toHaveLength(1);
  });

  it('empty text gives no lines', () => {
    expect(wrapText('', 700, 40, measure).lines).toEqual([]);
  });
});

describe('fitSingleLine', () => {
  it('leaves text that fits alone', () => {
    const r = fitSingleLine('ቡና', 900, 120, 40, measure);
    expect(r).toMatchObject({ text: 'ቡና', fontPx: 120, shrunk: false, truncated: false });
  });

  it('shrinks the headline to fit 900 px', () => {
    const r = fitSingleLine(HEADLINE, 900, 120, 40, measure);
    expect(r.shrunk).toBe(true);
    expect(r.truncated).toBe(false);
    expect(r.width).toBeLessThanOrEqual(900);
    expect(measure(HEADLINE, r.fontPx + 1)).toBeGreaterThan(900); // largest size that fits
  });

  it('truncates with an ellipsis below the minimum size', () => {
    const r = fitSingleLine(LONG, 900, 120, 40, measure);
    expect(r.truncated).toBe(true);
    expect(r.fontPx).toBe(40);
    expect(r.text.endsWith(ELLIPSIS)).toBe(true);
    expect(r.width).toBeLessThanOrEqual(900);
  });
});

describe('fitBlock (captions)', () => {
  it('keeps a short caption at full size', () => {
    const r = fitBlock('ኑ እና ቀምሱት', 840, 2, 64, 36, measure);
    expect(r).toMatchObject({ fontPx: 64, shrunk: false, truncated: false });
  });

  it('never returns more than 2 lines, truncating the last with an ellipsis', () => {
    const r = fitBlock(repeatToLength(PARAGRAPH, 200), 840, 2, 64, 36, measure);
    expect(r.lines.length).toBeLessThanOrEqual(2);
    expect(r.truncated).toBe(true);
    expect(r.lines[r.lines.length - 1]?.endsWith(ELLIPSIS)).toBe(true);
    for (const line of r.lines) expect(measure(line, r.fontPx)).toBeLessThanOrEqual(840);
  });
});

describe('repeatToLength', () => {
  it('reaches at least 200 graphemes', () => {
    expect(graphemes(repeatToLength(PARAGRAPH, 200)).length).toBeGreaterThanOrEqual(200);
  });
});
