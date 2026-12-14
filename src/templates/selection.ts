// Automatic clip selection (Q22, made for event-recap-01, usable by any
// template): fills a template's media slots from the media bin with a simple
// rule that an operator can predict.
//
// The rule:
//  1. Keep the bin's order (import order is usually shooting order).
//  2. Leave out files that cannot be used: unreadable ones, sound files, and
//     videos shorter than MIN_CLIP_S (1 s), which are usually accidental taps.
//     Photos are kept.
//  3. If more files are left than the template has media slots, take evenly
//     spaced ones across the whole list (index floor(i * n / slots)), so the
//     recap covers the beginning, the middle and the end of the event.
//  4. For a variable-length template, the video length follows from how many
//     were picked (src/templates/duration.ts); each video then uses the middle
//     part of the clip, as long as its share of the time, where the action
//     usually is. Fixed-length templates keep each clip's own trim.

import type { Manifest } from './manifest';
import { mediaSlots } from './manifest';
import { effectiveDurationS } from './duration';

export const MIN_CLIP_S = 1;

export interface Candidate {
  mediaId: string;
  kind: 'video' | 'image' | 'audio';
  /** Video length in seconds; null when unknown. */
  durationS: number | null;
  /** False when the file cannot be read or decoded here. */
  usable: boolean;
}

export interface Pick {
  mediaId: string;
  trimStartS?: number;
  trimEndS?: number;
}

export interface Selection {
  picks: Pick[];
  skipped: Array<{ mediaId: string; reason: string }>;
}

export function selectClips(manifest: Manifest, candidates: readonly Candidate[]): Selection {
  const skipped: Selection['skipped'] = [];
  const usable = candidates.filter((c) => {
    if (!c.usable) skipped.push({ mediaId: c.mediaId, reason: 'cannot be read' });
    else if (c.kind === 'audio') skipped.push({ mediaId: c.mediaId, reason: 'sound file' });
    else if (c.kind === 'video' && c.durationS !== null && c.durationS < MIN_CLIP_S) skipped.push({ mediaId: c.mediaId, reason: `shorter than ${MIN_CLIP_S} s` });
    else return true;
    return false;
  });
  const n = mediaSlots(manifest).length;
  let chosen = usable;
  if (usable.length > n) {
    const keep = new Set<number>();
    for (let i = 0; i < n; i++) keep.add(Math.floor((i * usable.length) / n));
    chosen = usable.filter((_, i) => keep.has(i));
    usable.forEach((c, i) => {
      if (!keep.has(i)) skipped.push({ mediaId: c.mediaId, reason: 'more clips than slots (evenly spaced ones kept)' });
    });
  }
  const v = manifest.format.variable;
  const share = v && chosen.length > 0 ? (effectiveDurationS(manifest, chosen.length) - v.fixedS) / chosen.length : null;
  const picks = chosen.map((c): Pick => {
    if (share === null || c.kind !== 'video' || c.durationS === null || c.durationS <= share) return { mediaId: c.mediaId };
    const start = Math.round(((c.durationS - share) / 2) * 1000) / 1000;
    return { mediaId: c.mediaId, trimStartS: start, trimEndS: Math.round((start + share) * 1000) / 1000 };
  });
  return { picks, skipped };
}
