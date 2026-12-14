// Trim: which part of a video (or sound) clip is used, as in and out points in
// seconds from the start of the file. Pure.

export interface Trim {
  inS: number;
  outS: number;
}

export interface TrimLimits {
  /** Length of the source clip in seconds. */
  durationS: number;
  /** Longest part allowed (a slot's maxDuration), if any. */
  maxLengthS?: number;
  /** Frame rate used for the shortest allowed length and for snapping. */
  fps?: number;
}

export type TrimResult = { ok: true; trim: Trim } | { ok: false; error: string };

const DEFAULT_FPS = 30;
// Tolerance for float noise (e.g. 7.000000001 s against a 7 s limit).
const EPS = 1e-6;

export function trimLength(trim: Trim): number {
  return trim.outS - trim.inS;
}

/** Shortest allowed part: one frame. */
export function minTrimLength(fps = DEFAULT_FPS): number {
  return 1 / fps;
}

export function validateTrim(trim: Trim, limits: TrimLimits): TrimResult {
  const fps = limits.fps ?? DEFAULT_FPS;
  const { inS, outS } = trim;
  if (!Number.isFinite(inS) || !Number.isFinite(outS)) return { ok: false, error: 'In and out points must be numbers.' };
  if (!Number.isFinite(limits.durationS) || limits.durationS <= 0) return { ok: false, error: 'The clip has no length.' };
  if (inS < -EPS) return { ok: false, error: 'The in point is before the start of the clip.' };
  if (outS > limits.durationS + EPS) return { ok: false, error: 'The out point is after the end of the clip.' };
  if (outS - inS < minTrimLength(fps) - EPS) return { ok: false, error: 'The out point must be at least one frame after the in point.' };
  if (limits.maxLengthS !== undefined && outS - inS > limits.maxLengthS + EPS) {
    return { ok: false, error: `This slot uses at most ${limits.maxLengthS} s; shorten the part you picked.` };
  }
  return { ok: true, trim: { inS: Math.max(0, inS), outS: Math.min(limits.durationS, outS) } };
}

/** The whole clip, cut to maxLengthS from the start when the slot has a limit. */
export function defaultTrim(limits: TrimLimits): Trim {
  const outS = limits.maxLengthS !== undefined ? Math.min(limits.durationS, limits.maxLengthS) : limits.durationS;
  return { inS: 0, outS };
}

/** Nearest frame boundary. */
export function snapToFrame(seconds: number, fps = DEFAULT_FPS): number {
  return Math.round(seconds * fps) / fps;
}

/**
 * Turns any requested trim into a valid one: inside the clip, at least one
 * frame long, at most maxLengthS long. Moving the in point keeps the out point
 * where it can, and the reverse; `edited` says which point the operator moved.
 */
export function clampTrim(trim: Trim, limits: TrimLimits, edited: 'in' | 'out' = 'in'): Trim {
  const fps = limits.fps ?? DEFAULT_FPS;
  const dur = Math.max(minTrimLength(fps), limits.durationS);
  const minLen = Math.min(minTrimLength(fps), dur);
  const maxLen = Math.min(dur, limits.maxLengthS ?? dur);
  const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
  let inS = Math.min(Math.max(0, finite(trim.inS, 0)), dur - minLen);
  let outS = Math.min(Math.max(minLen, finite(trim.outS, dur)), dur);
  if (edited === 'in') {
    if (outS - inS < minLen) outS = Math.min(dur, inS + minLen);
    if (outS - inS > maxLen) outS = inS + maxLen;
  } else {
    if (outS - inS < minLen) inS = Math.max(0, outS - minLen);
    if (outS - inS > maxLen) inS = outS - maxLen;
  }
  return { inS, outS };
}
