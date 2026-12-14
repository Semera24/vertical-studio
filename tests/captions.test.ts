import { describe, expect, it } from 'vitest';
import {
  CAPTION_STYLE_LIST,
  HIGHLIGHT,
  cueAt,
  cuesFromTaps,
  cueWords,
  drawCaptions,
  emptyTrack,
  formatSrtTime,
  layoutCaption,
  manualProvider,
  mergeWithNext,
  parseSrtTime,
  setCueText,
  setCueTimes,
  shiftCues,
  splitCue,
  trackFromJson,
  trackFromSrt,
  trackToJson,
  trackToSrt,
  validateTrack,
  wordFill,
  wordIndexAt,
  wordsForLayout,
  type CaptionTrack,
  type Cue,
} from '../src/captions';
import { rectInside, safeRect, SAFE_ZONE_PRESETS } from '../src/engine/safe-zones';
import type { Measure } from '../src/engine/text/layout';
import { RecordingContext } from './helpers/recording-ctx';

const measure: Measure = (text, px) => text.length * px * 0.5;

function track(cues: CaptionTrack['cues'], style: CaptionTrack['style'] = 'bold-bottom'): CaptionTrack {
  return { ...emptyTrack('am', style), cues };
}

const AMHARIC: CaptionTrack = track([
  { id: 'c1', start: 0.5, end: 2.5, text: 'እንኳን ደህና መጡ።' },
  { id: 'c2', start: 2.5, end: 5, text: 'ሰላም ካፌ፤ ትኩስ ቡና በየቀኑ' },
  { id: 'c3', start: 5.2, end: 7, text: 'Coffee 120 ብር' },
]);

describe('model', () => {
  it('finds the cue at a time (start inclusive, end exclusive)', () => {
    expect(cueAt(AMHARIC, 0.4)).toBeUndefined();
    expect(cueAt(AMHARIC, 0.5)?.id).toBe('c1');
    expect(cueAt(AMHARIC, 2.5)?.id).toBe('c2');
    expect(cueAt(AMHARIC, 5.1)).toBeUndefined();
  });

  it('derives word times by grapheme count, covering the whole cue', () => {
    const words = cueWords({ id: 'x', start: 1, end: 3, text: 'ሰላም ካፌ' });
    expect(words.map((w) => w.text)).toEqual(['ሰላም ', 'ካፌ']);
    expect(words[0]?.start).toBe(1);
    expect(words[0]?.end).toBeCloseTo(1 + 2 * (3 / 5), 10);
    expect(words[1]?.end).toBe(3);
    expect(wordIndexAt(words, 0.9)).toBe(-1);
    expect(wordIndexAt(words, 2.5)).toBe(1);
  });

  it('karaoke fill goes 0 → 1 across a word', () => {
    const w = { text: 'a', start: 1, end: 2 };
    expect(wordFill(w, 0.5)).toBe(0);
    expect(wordFill(w, 1.5)).toBe(0.5);
    expect(wordFill(w, 3)).toBe(1);
  });
});

describe('keyboard timing', () => {
  it('turns typed lines and key taps into cues', () => {
    const cues = cuesFromTaps(['ሰላም', 'ቡና', 'ካፌ'], [1, 2.5, 4], 6);
    expect(cues.map((c) => [c.start, c.end, c.text])).toEqual([
      [1, 2.5, 'ሰላም'],
      [2.5, 4, 'ቡና'],
      [4, 6, 'ካፌ'],
    ]);
  });

  it('caps long gaps, ignores untapped lines, and sorts taps', () => {
    const cues = cuesFromTaps(['a', 'b', 'c'], [12, 1], 30);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ start: 1, end: 8, text: 'a' }); // 7 s max
    expect(cues[1]).toMatchObject({ start: 12, end: 15, text: 'b' }); // last cue 3 s
  });

  it('the manual provider builds a track offline', () => {
    expect(manualProvider.requiresNetwork).toBe(false);
    expect(manualProvider.transcribe).toBeUndefined();
    const t = manualProvider.fromTaps(['ሰላም'], [0], 2, 'am');
    expect(t.cues).toHaveLength(1);
    expect(t.language).toBe('am');
  });
});

describe('editing', () => {
  it('changing text keeps the times (C2)', () => {
    const t = setCueText(AMHARIC, 'c2', 'ሰላም');
    expect(t.cues[1]).toEqual({ id: 'c2', start: 2.5, end: 5, text: 'ሰላም' });
  });

  it('setting times re-sorts and rejects bad times', () => {
    const t = setCueTimes(AMHARIC, 'c3', 0, 0.4);
    expect(t.cues.map((c) => c.id)).toEqual(['c3', 'c1', 'c2']);
    expect(() => setCueTimes(AMHARIC, 'c1', 2, 1)).toThrow();
  });

  it('splits an Amharic cue at a word boundary at that word\'s time', () => {
    const t = splitCue(AMHARIC, 'c2', 2);
    const words = cueWords(AMHARIC.cues[1] ?? { id: '', start: 0, end: 0, text: '' });
    expect(t.cues).toHaveLength(4);
    expect(t.cues[1]).toMatchObject({ id: 'c2', start: 2.5, text: 'ሰላም ካፌ፤' });
    expect(t.cues[2]).toMatchObject({ id: 'c4', end: 5, text: 'ትኩስ ቡና በየቀኑ' });
    expect(t.cues[1]?.end).toBe(Math.round((words[2]?.start ?? 0) * 1000) / 1000);
    expect(t.cues[2]?.start).toBe(t.cues[1]?.end);
    expect(() => splitCue(AMHARIC, 'c2', 0)).toThrow();
  });

  it('merges a cue with the next one', () => {
    const t = mergeWithNext(AMHARIC, 'c1');
    expect(t.cues).toHaveLength(2);
    expect(t.cues[0]).toEqual({ id: 'c1', start: 0.5, end: 5, text: 'እንኳን ደህና መጡ። ሰላም ካፌ፤ ትኩስ ቡና በየቀኑ' });
    expect(() => mergeWithNext(AMHARIC, 'c3')).toThrow();
  });

  it('shifts cues from a time on, never below zero', () => {
    const later = shiftCues(AMHARIC, 1, 2.5);
    expect(later.cues.map((c) => c.start)).toEqual([0.5, 3.5, 6.2]);
    const earlier = shiftCues(AMHARIC, -2);
    expect(earlier.cues[0]).toMatchObject({ start: 0, end: 2 }); // kept its 2 s length
    expect(earlier.cues[1]).toMatchObject({ start: 0.5, end: 3 });
  });

  it('validation finds errors and warnings', () => {
    const bad = track([
      { id: 'c1', start: 0, end: 2, text: 'ok' },
      { id: 'c2', start: 1.5, end: 1.7, text: ' ' },
      { id: 'c3', start: 3, end: 2, text: 'x' },
      { id: 'c4', start: 4, end: 12, text: 'ይህ በጣም ረጅም የሆነ መግለጫ ጽሑፍ ነው ከሰላሳ ሁለት ፊደላት በላይ ያለው' },
    ]);
    const issues = validateTrack(bad, 10);
    const kinds = issues.map((i) => `${i.cueId}:${i.kind}:${i.level}`);
    expect(kinds).toContain('c1:overlap:error');
    expect(kinds).toContain('c2:empty-text:error');
    expect(kinds).toContain('c2:too-short:warning');
    expect(kinds).toContain('c3:bad-times:error');
    expect(kinds).toContain('c4:past-end:error');
    expect(kinds).toContain('c4:long-line:warning');
    expect(validateTrack(AMHARIC, 10)).toEqual([]);
  });
});

describe('import and export', () => {
  it('formats and parses SRT times', () => {
    expect(formatSrtTime(3723.5)).toBe('01:02:03,500');
    expect(formatSrtTime(0.0004)).toBe('00:00:00,000');
    expect(parseSrtTime('01:02:03,500')).toBe(3723.5);
    expect(parseSrtTime('00:00:01.5')).toBe(1.5);
    expect(parseSrtTime('nope')).toBeNull();
  });

  it('round-trips Amharic through SRT', () => {
    const srt = trackToSrt(AMHARIC);
    expect(srt.startsWith('1\r\n00:00:00,500 --> 00:00:02,500\r\nእንኳን ደህና መጡ።\r\n')).toBe(true);
    const back = trackFromSrt(srt);
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.track.cues).toEqual(AMHARIC.cues);
  });

  it('reads messy SRT: BOM, LF, dots, missing index, tags, two lines', () => {
    const text = '\uFEFF00:00:01.000 --> 00:00:02.000 X1:40\n<i>ሰላም</i>\nካፌ\n\n\n7\n00:00:03,000 --> 00:00:04,000\nቡና\n';
    const r = trackFromSrt(text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.track.cues).toEqual([
        { id: 'c1', start: 1, end: 2, text: 'ሰላም\nካፌ' },
        { id: 'c2', start: 3, end: 4, text: 'ቡና' },
      ]);
    }
    const broken = trackFromSrt('1\n00:00:01 --> later\nx');
    expect(broken.ok).toBe(false);
  });

  it('round-trips JSON with word timings and rejects bad JSON', () => {
    const withWords = track([{ id: 'c1', start: 0, end: 1, text: 'ሰላም ካፌ', words: [{ text: 'ሰላም ', start: 0, end: 0.5 }, { text: 'ካፌ', start: 0.5, end: 1 }] }]);
    const back = trackFromJson(trackToJson(withWords));
    expect(back.ok && back.track).toEqual(withWords);
    expect(trackFromJson('{').ok).toBe(false);
    const wrong = trackFromJson(JSON.stringify({ ...withWords, style: 'neon' }));
    expect(wrong.ok).toBe(false);
  });
});

describe('styles', () => {
  const safe = safeRect('universal');
  const bottomUi = 1920 - SAFE_ZONE_PRESETS.universal.margins.bottom;
  const texts = ['ሰላም', AMHARIC.cues[1]?.text ?? '', 'ቡና '.repeat(67), 'እንኳንደህናመጣችሁወደሰላምካፌበጣምእናመሰግናለንእንኳንደህናመጣችሁ'];

  it('lists exactly the five required styles', () => {
    expect(CAPTION_STYLE_LIST.map((s) => s.id)).toEqual(['plain', 'bold-bottom', 'word-highlight', 'boxed', 'karaoke']);
  });

  for (const style of CAPTION_STYLE_LIST) {
    it(`${style.id}: at most 2 lines, inside the safe zone, above the bottom UI zone`, () => {
      for (const text of texts) {
        const layout = layoutCaption(text, style, measure);
        expect(layout).not.toBeNull();
        if (!layout) continue;
        expect(layout.lines.length).toBeLessThanOrEqual(2);
        expect(rectInside(layout.rect, safe)).toBe(true);
        expect(layout.rect.y + layout.rect.height).toBeLessThanOrEqual(bottomUi);
        for (const line of layout.lines) expect(line.width).toBeLessThanOrEqual(safe.width);
      }
    });

    it(`${style.id}: draws, balances save/restore, and is deterministic`, () => {
      const t = track(AMHARIC.cues, style.id);
      const a = new RecordingContext();
      drawCaptions(a, t, 3.3, 'Noto Sans Ethiopic');
      const b = new RecordingContext();
      drawCaptions(b, t, 3.3, 'Noto Sans Ethiopic');
      expect(a.log).toEqual(b.log);
      expect(a.log.some((l) => l.startsWith('fillText'))).toBe(true);
      expect(a.log.filter((l) => l.startsWith('save(')).length).toBe(a.log.filter((l) => l.startsWith('restore(')).length);
    });
  }

  it('draws nothing between cues', () => {
    const ctx = new RecordingContext();
    expect(drawCaptions(ctx, AMHARIC, 5.1, 'x')).toBeNull();
    expect(ctx.log).toEqual([]);
  });

  it('word highlight colours the spoken word only', () => {
    const t = track([{ id: 'c1', start: 0, end: 3, text: 'ሰላም ካፌ ቡና', words: [{ text: 'ሰላም ', start: 0, end: 1 }, { text: 'ካፌ ', start: 1, end: 2 }, { text: 'ቡና', start: 2, end: 3 }] }], 'word-highlight');
    const ctx = new RecordingContext();
    drawCaptions(ctx, t, 1.5, 'x');
    const highlighted = ctx.log.filter((l) => l.startsWith('fillText') && l.includes(`{${JSON.stringify(HIGHLIGHT)}|`));
    expect(highlighted.map((l) => /fillText\("([^"]*)"/.exec(l)?.[1])).toEqual(['ካፌ ']);
  });

  it('karaoke fills words already spoken', () => {
    const t = track([{ id: 'c1', start: 0, end: 3, text: 'ሰላም ካፌ ቡና', words: [{ text: 'ሰላም ', start: 0, end: 1 }, { text: 'ካፌ ', start: 1, end: 2 }, { text: 'ቡና', start: 2, end: 3 }] }], 'karaoke');
    const ctx = new RecordingContext();
    drawCaptions(ctx, t, 1.5, 'x');
    const filled = ctx.log.filter((l) => l.startsWith('fillText') && l.includes(`{${JSON.stringify(HIGHLIGHT)}|`)).map((l) => /fillText\("([^"]*)"/.exec(l)?.[1]);
    expect(filled).toEqual(['ሰላም ', 'ካፌ ']);
  });
});

describe('word-timing fallback in wordsForLayout (Q11)', () => {
  const style = CAPTION_STYLE_LIST[2] ?? CAPTION_STYLE_LIST[0];
  if (!style) throw new Error('no styles');

  /** Cues whose provider words do not match the drawn words, so the estimate is used. */
  const cases: Array<[string, Cue]> = [
    ['provider gave too few words', { id: 'a', start: 1.25, end: 4.5, text: 'ሰላም ካፌ፤ ትኩስ ቡና በየቀኑ', words: [{ text: 'ሰላም ካፌ፤', start: 1.25, end: 2 }] }],
    ['provider gave too many words', { id: 'b', start: 0, end: 2, text: 'Coffee 120 ብር', words: [{ text: 'Cof', start: 0, end: 0.5 }, { text: 'fee', start: 0.5, end: 1 }, { text: '120', start: 1, end: 1.5 }, { text: 'ብር', start: 1.5, end: 2 }] }],
    ['many words in a very short cue', { id: 'c', start: 10, end: 10.3, text: 'a b c d e f g h i j k l', words: [] }],
    ['one over-long Amharic word', { id: 'd', start: 3, end: 7, text: 'እንኳንደህናመጣችሁወደሰላምካፌበጣምእናመሰግናለንእንኳንደህናመጣችሁ', words: [{ text: 'x', start: 3, end: 4 }, { text: 'y', start: 4, end: 7 }] }],
  ];

  for (const [name, cue] of cases) {
    it(`estimates timings that are monotonic, cover the cue exactly and are never zero-length (${name})`, () => {
      const layout = layoutCaption(cue.text, style, measure);
      if (!layout) throw new Error('no layout');
      const words = wordsForLayout(cue, layout);
      expect(words.length).toBeGreaterThan(0);
      // The provider's timings were not used.
      expect(words).not.toEqual(cue.words);
      expect(words[0]?.start).toBe(cue.start);
      expect(words.at(-1)?.end).toBe(cue.end);
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (!w) continue;
        expect(w.end - w.start).toBeGreaterThan(0);
        const next = words[i + 1];
        if (next) {
          expect(next.start).toBe(w.end); // contiguous: no gap, no overlap
          expect(next.start).toBeGreaterThan(w.start);
        }
      }
    });
  }

  it('uses the provider timings when they match the drawn words', () => {
    const cue: Cue = { id: 'e', start: 0, end: 3, text: 'ሰላም ካፌ ቡና', words: [{ text: 'ሰላም ', start: 0, end: 1 }, { text: 'ካፌ ', start: 1, end: 2.2 }, { text: 'ቡና', start: 2.2, end: 3 }] };
    const layout = layoutCaption(cue.text, style, measure);
    if (!layout) throw new Error('no layout');
    expect(wordsForLayout(cue, layout)).toEqual(cue.words);
  });
});
