import { describe, expect, it } from 'vitest';
import { formatS4Report, type S4ReportInput } from '../spikes/s4-text/src/report';

const base: S4ReportInput = {
  userAgent: 'UA/1',
  faces: [{ label: 'Ethiopic 400', status: 'loaded', error: null, ms: 12 }],
  checks: [{ query: '400 40px "Noto Sans Ethiopic"', sample: 'ቡና', result: true }],
  segmenterAm: true,
  segmenterAvailable: true,
  paragraphGraphemes: 227,
  paragraphCodePoints: 227,
  fallback: { notoWidth: 227, missingWidth: 211 },
  safeZone: 'bottom 420px',
  items: [
    { id: 'a', label: 'Headline', fontPx: 66, boxWidth: 868, measuredWidth: 863.1, inkHeight: 60, boxHeight: 120, lines: ['የኢትዮጵያ ቡና መረጃ በአዲስ አበባ'], shrunk: true, truncated: false, brokenWords: [] },
    { id: 'c', label: 'Mixed lines', fontPx: 60, boxWidth: 868, measuredWidth: 530.2, inkHeight: 126, boxHeight: 150, lines: ['ቡና 120 ብር', 'Coffee 120 ETB ቡና'], shrunk: false, truncated: false, brokenWords: [] },
  ],
};

describe('S4 report', () => {
  it('lists fonts, segmenter support, widths, lines and what was shrunk', () => {
    const text = formatS4Report(base);
    expect(text).toContain('User agent: UA/1');
    expect(text).toContain('Ethiopic 400: loaded, 12 ms');
    expect(text).toContain('supports "am": yes');
    expect(text).toContain('Paragraph length: 227 graphemes, 227 code points');
    expect(text).toContain('font 66px, widest line 863.1 px of 868 px text area');
    expect(text).toContain('line 2: Coffee 120 ETB ቡና');
    expect(text).toContain('(a) shrunk to 66px');
    expect(text).not.toContain('(c) shrunk');
  });

  it('says "none" when nothing was shrunk or truncated, and names the fallback method', () => {
    const text = formatS4Report({ ...base, segmenterAm: false, items: [] });
    expect(text).toContain('Method: split on spaces');
    expect(text.split('## Shrunk or truncated')[1]).toContain('none');
  });
});
