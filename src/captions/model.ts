// Caption track model. Times are seconds from the start of the video.
// Edits never move timestamps unless the operation is about time (C2).

import * as z from 'zod';
import { CAPTION_STYLES } from '../templates/manifest';
import { graphemes, wrapUnits } from '../engine/text/layout';

export const wordSchema = z.strictObject({
  text: z.string(),
  start: z.number().min(0),
  end: z.number().min(0),
});

export const cueSchema = z.strictObject({
  id: z.string().min(1),
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string(),
  /** Word timings from a provider. When absent they are derived from the text. */
  words: z.array(wordSchema).optional(),
});

export const trackSchema = z.strictObject({
  version: z.literal(1),
  language: z.enum(['am', 'en', 'mixed']),
  style: z.enum(CAPTION_STYLES),
  cues: z.array(cueSchema),
});

export type Word = z.infer<typeof wordSchema>;
export type Cue = z.infer<typeof cueSchema>;
export type CaptionTrack = z.infer<typeof trackSchema>;
export type CaptionLanguage = CaptionTrack['language'];

export const MIN_CUE_S = 0.3;
/** Requirements C3: "max about 32 characters per line" (a warning, not a hard limit). */
export const MAX_CHARS_PER_LINE = 32;
export const MAX_LINES = 2;

export function emptyTrack(language: CaptionLanguage = 'am', style: CaptionTrack['style'] = 'bold-bottom'): CaptionTrack {
  return { version: 1, language, style, cues: [] };
}

/** Cue ids are "c1", "c2", …; the next free one for this track. */
export function nextCueId(track: CaptionTrack): string {
  let max = 0;
  for (const c of track.cues) {
    const m = /^c(\d+)$/.exec(c.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `c${max + 1}`;
}

/** Cues sorted by start (then end). Returns a new track. */
export function sortCues(track: CaptionTrack): CaptionTrack {
  return { ...track, cues: [...track.cues].sort((a, b) => a.start - b.start || a.end - b.end) };
}

/** The cue showing at time t, if any (start inclusive, end exclusive). */
export function cueAt(track: CaptionTrack, t: number): Cue | undefined {
  return track.cues.find((c) => t >= c.start && t < c.end);
}

/**
 * Shares the time from `start` to `end` between `units` in proportion to each
 * unit's grapheme count (at least 1). The result is contiguous, starts exactly
 * at `start`, ends exactly at `end`, and every unit gets a positive duration
 * when end > start.
 */
export function estimateWordTimes(units: readonly string[], start: number, end: number): Word[] {
  const weights = units.map((u) => Math.max(1, graphemes(u.trim()).length));
  const total = weights.reduce((a, b) => a + b, 0);
  const span = end - start;
  const words: Word[] = [];
  let acc = 0;
  let from = start;
  units.forEach((u, i) => {
    acc += weights[i] ?? 1;
    const to = i === units.length - 1 ? end : start + (span * acc) / total;
    words.push({ text: u, start: from, end: to });
    from = to;
  });
  return words;
}

/**
 * Word timings for a cue. Uses the provider's words if present; otherwise
 * splits the text into wrap units (a word with its punctuation) and estimates
 * their times with estimateWordTimes.
 */
export function cueWords(cue: Cue): Word[] {
  if (cue.words && cue.words.length > 0) return cue.words;
  return estimateWordTimes(wrapUnits(cue.text.trim()).units, cue.start, cue.end);
}

/** Index of the word being spoken at t (the last word whose start ≤ t), or -1 before the first. */
export function wordIndexAt(words: readonly Word[], t: number): number {
  let index = -1;
  words.forEach((w, i) => {
    if (t >= w.start) index = i;
  });
  return index;
}
