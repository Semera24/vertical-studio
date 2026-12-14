// Editing operations on a caption track. All return a new track; none mutate.

import { graphemes, wrapUnits } from '../engine/text/layout';
import { cueWords, MAX_CHARS_PER_LINE, MAX_LINES, MIN_CUE_S, nextCueId, sortCues, type CaptionTrack, type Cue } from './model';

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/**
 * Keyboard timing (B7): the operator types the caption lines first, then plays
 * the clip and presses a key when each line should appear. Cue i runs from tap
 * i to tap i+1 (or until `maxCueS`). The last cue ends at the clip end or after
 * `lastCueS`. Lines without a tap are ignored. Taps out of order are sorted.
 */
export function cuesFromTaps(
  lines: readonly string[],
  taps: readonly number[],
  clipEndS: number,
  options: { maxCueS?: number; lastCueS?: number; gapS?: number } = {},
): Cue[] {
  const maxCue = options.maxCueS ?? 7;
  const lastCue = options.lastCueS ?? 3;
  const gap = options.gapS ?? 0;
  const sorted = [...taps].sort((a, b) => a - b);
  const count = Math.min(lines.length, sorted.length);
  const cues: Cue[] = [];
  for (let i = 0; i < count; i++) {
    const start = Math.max(0, sorted[i] ?? 0);
    const next = sorted[i + 1];
    const natural = next !== undefined && i + 1 < count ? next - gap : Math.min(clipEndS, start + lastCue);
    const end = Math.min(natural, start + maxCue, clipEndS);
    if (end - start <= 0) continue;
    cues.push({ id: `c${i + 1}`, start: round3(start), end: round3(end), text: (lines[i] ?? '').trim() });
  }
  return cues;
}

function replaceCue(track: CaptionTrack, id: string, make: (cue: Cue) => Cue[]): CaptionTrack {
  const i = track.cues.findIndex((c) => c.id === id);
  if (i < 0) throw new Error(`No cue "${id}"`);
  const cue = track.cues[i];
  if (!cue) throw new Error(`No cue "${id}"`);
  return { ...track, cues: [...track.cues.slice(0, i), ...make(cue), ...track.cues.slice(i + 1)] };
}

/** Changes a cue's text without touching its times. Provider word timings are dropped (they no longer match). */
export function setCueText(track: CaptionTrack, id: string, text: string): CaptionTrack {
  return replaceCue(track, id, (c) => {
    const { words: _dropped, ...rest } = c;
    return [{ ...rest, text }];
  });
}

/** Sets a cue's times (the "drag" case). */
export function setCueTimes(track: CaptionTrack, id: string, start: number, end: number): CaptionTrack {
  if (!(end > start) || start < 0) throw new Error(`Bad times ${start}–${end}`);
  // Provider word timings no longer match new cue times, so they are dropped.
  return sortCues(
    replaceCue(track, id, (c) => {
      const { words: _dropped, ...rest } = c;
      return [{ ...rest, start: round3(start), end: round3(end) }];
    }),
  );
}

/**
 * Splits a cue at a word boundary. `atWord` is the index of the first word of
 * the second part (1..words-1). The split time is that word's start time, so
 * the timing of the spoken words is kept.
 */
export function splitCue(track: CaptionTrack, id: string, atWord: number): CaptionTrack {
  const newId = nextCueId(track);
  return replaceCue(track, id, (c) => {
    const words = cueWords(c);
    if (atWord < 1 || atWord >= words.length) throw new Error(`Cannot split "${id}" before word ${atWord}`);
    const at = words[atWord]?.start ?? c.start;
    const firstText = words.slice(0, atWord).map((w) => w.text).join('').trimEnd();
    const secondText = words.slice(atWord).map((w) => w.text).join('').trimEnd();
    const keepWords = c.words !== undefined;
    const first: Cue = { id: c.id, start: c.start, end: round3(at), text: firstText };
    const second: Cue = { id: newId, start: round3(at), end: c.end, text: secondText };
    if (keepWords) {
      first.words = words.slice(0, atWord);
      second.words = words.slice(atWord);
    }
    return [first, second];
  });
}

/** Merges cue `id` with the cue right after it. Text is joined with a space; times span both. */
export function mergeWithNext(track: CaptionTrack, id: string): CaptionTrack {
  const sorted = sortCues(track);
  const i = sorted.cues.findIndex((c) => c.id === id);
  const a = sorted.cues[i];
  const b = sorted.cues[i + 1];
  if (!a || !b) throw new Error(`Cue "${id}" has no next cue to merge with`);
  const merged: Cue = { id: a.id, start: a.start, end: Math.max(a.end, b.end), text: `${a.text.trimEnd()} ${b.text.trimStart()}`.trim() };
  if (a.words && b.words) merged.words = [...a.words, ...b.words];
  return { ...sorted, cues: [...sorted.cues.slice(0, i), merged, ...sorted.cues.slice(i + 2)] };
}

/**
 * Moves cues by `deltaS` (negative = earlier). Only cues starting at or after
 * `fromS` move. Times never go below 0; a cue pushed before 0 keeps its length.
 */
export function shiftCues(track: CaptionTrack, deltaS: number, fromS = 0): CaptionTrack {
  const cues = track.cues.map((c) => {
    if (c.start < fromS) return c;
    const d = Math.max(deltaS, -c.start);
    const moved: Cue = { ...c, start: round3(c.start + d), end: round3(c.end + d) };
    if (c.words) moved.words = c.words.map((w) => ({ ...w, start: round3(w.start + d), end: round3(w.end + d) }));
    return moved;
  });
  return sortCues({ ...track, cues });
}

export type IssueKind = 'empty-text' | 'bad-times' | 'too-short' | 'overlap' | 'past-end' | 'long-line' | 'too-many-lines';

export interface Issue {
  cueId: string;
  kind: IssueKind;
  /** Errors break export; warnings are shown but allowed. */
  level: 'error' | 'warning';
  message: string;
}

/**
 * Checks a track. Errors: empty text, end ≤ start, overlap with the next cue,
 * ending after the video. Warnings: shorter than 0.3 s, a line longer than
 * about 32 characters, more than 2 lines of typed line breaks.
 */
export function validateTrack(track: CaptionTrack, videoDurationS?: number): Issue[] {
  const issues: Issue[] = [];
  const cues = sortCues(track).cues;
  cues.forEach((c, i) => {
    const add = (kind: IssueKind, level: Issue['level'], message: string) => issues.push({ cueId: c.id, kind, level, message });
    if (c.text.trim().length === 0) add('empty-text', 'error', 'Caption has no text.');
    if (!(c.end > c.start)) add('bad-times', 'error', `Ends (${c.end}) before it starts (${c.start}).`);
    else if (c.end - c.start < MIN_CUE_S) add('too-short', 'warning', `Shows for only ${(c.end - c.start).toFixed(2)} s.`);
    const next = cues[i + 1];
    if (next && next.start < c.end) add('overlap', 'error', `Overlaps caption ${next.id}.`);
    if (videoDurationS !== undefined && c.end > videoDurationS + 1e-6) add('past-end', 'error', `Ends after the video (${videoDurationS} s).`);
    const typedLines = c.text.split('\n');
    if (typedLines.length > MAX_LINES) add('too-many-lines', 'warning', `Has ${typedLines.length} lines; captions show at most ${MAX_LINES}.`);
    const total = graphemes(c.text.replace(/\n/g, ' ').trim()).length;
    if (total > MAX_CHARS_PER_LINE * MAX_LINES) add('long-line', 'warning', `${total} characters; about ${MAX_CHARS_PER_LINE * MAX_LINES} fit in ${MAX_LINES} lines.`);
    else for (const line of typedLines) {
      if (graphemes(line.trim()).length > MAX_CHARS_PER_LINE) add('long-line', 'warning', `A line is longer than about ${MAX_CHARS_PER_LINE} characters.`);
    }
  });
  return issues;
}

/** Words of a text (for the split UI). */
export function cueWordTexts(text: string): string[] {
  return wrapUnits(text).units;
}
