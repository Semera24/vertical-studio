// Pure helpers for the S2 spike. No browser APIs, so Vitest can test them.

export const OUT_WIDTH = 1080;
export const OUT_HEIGHT = 1920;

export type Rotation = 0 | 90 | 180 | 270;

/** Where the whole (rotated) source lands on the output canvas when it covers the frame. */
export interface CoverPlacement {
  /** Scale from source pixels to output pixels. */
  scale: number;
  /** Top-left of the rotated source image, in output pixels (zero or negative). */
  x: number;
  y: number;
  /** Size of the rotated source image, in output pixels (at least the output size). */
  width: number;
  height: number;
}

/**
 * Size of a source once its rotation is applied: 90 and 270 swap width and height.
 * Phone clips often store a portrait video as landscape pixels plus a 90° rotation.
 */
export function rotatedSize(width: number, height: number, rotation: Rotation): { width: number; height: number } {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/**
 * Scale the (already rotated) source to fill outW x outH, then slide the crop so the
 * focus point (0..1 in each axis of the source) is as close to the centre as the edges allow.
 */
export function coverPlacement(
  srcWidth: number,
  srcHeight: number,
  focusX: number,
  focusY: number,
  outW: number = OUT_WIDTH,
  outH: number = OUT_HEIGHT,
): CoverPlacement {
  const scale = Math.max(outW / srcWidth, outH / srcHeight);
  const width = srcWidth * scale;
  const height = srcHeight * scale;
  const x = clamp(outW / 2 - clamp(focusX, 0, 1) * width, outW - width, 0);
  const y = clamp(outH / 2 - clamp(focusY, 0, 1) * height, outH - height, 0);
  return { scale, x, y, width, height };
}

/** n deterministic pseudo-random times in [0, duration), from a seeded generator (mulberry32). */
export function seededTimes(n: number, duration: number, seed = 12345): number[] {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(next() * duration);
  return out;
}

export interface Stats {
  count: number;
  mean: number;
  median: number;
  p95: number;
  max: number;
}

export function stats(values: readonly number[]): Stats {
  if (values.length === 0) return { count: 0, mean: 0, median: 0, p95: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const mean = sorted.reduce((s, v) => s + v, 0) / sorted.length;
  return { count: sorted.length, mean, median: at(0.5), p95: at(0.95), max: sorted[sorted.length - 1] ?? 0 };
}

export function formatMs(ms: number): string {
  return `${ms.toFixed(1)} ms`;
}

export function formatMb(bytes: number | undefined): string {
  return bytes === undefined ? 'not available' : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---- Report --------------------------------------------------------------

export interface ClipInfo {
  fileName: string;
  fileBytes: number;
  container: string;
  codec: string;
  codecString: string;
  codedWidth: number;
  codedHeight: number;
  rotation: Rotation;
  displayWidth: number;
  displayHeight: number;
  durationS: number;
  frameRate: number | null;
  canDecode: boolean;
}

export interface MemoryReading {
  label: string;
  /** performance.memory.usedJSHeapSize, or undefined if the browser does not expose it. */
  jsHeapBytes: number | undefined;
}

export interface ScrubResult {
  inputs: number;
  draws: number;
  /** Input events that were skipped because a newer one arrived first. */
  skipped: number;
  latency: Stats;
  /** Draws whose frame was not the frame for the time it was asked for. */
  wrongFrames: number;
  /** Time from the last input to the last frame on screen. */
  settleMs: number;
  finalMatches: boolean;
}

export interface S2ReportInput {
  userAgent: string;
  hardwareConcurrency: number | undefined;
  deviceMemoryGb: number | undefined;
  clip: ClipInfo | null;
  openMs: number | null;
  firstFrameMs: number | null;
  seek: Stats | null;
  seekWrongFrames: number | null;
  sequential: { frames: number; seconds: number; fps: number } | null;
  scrub: ScrubResult | null;
  memory: readonly MemoryReading[];
  notes: readonly string[];
}

/** Plain-text report for pasting back to a reviewer. */
export function formatS2Report(r: S2ReportInput): string {
  const lines: string[] = [];
  const add = (s = ''): void => {
    lines.push(s);
  };
  add('S2 decode proof report');
  add();
  add('## Machine');
  add(`User agent: ${r.userAgent}`);
  add(`navigator.hardwareConcurrency: ${r.hardwareConcurrency ?? 'not available'}`);
  add(`navigator.deviceMemory: ${r.deviceMemoryGb === undefined ? 'not available' : `${r.deviceMemoryGb} GB (rounded by the browser)`}`);
  add();
  add('## Clip');
  if (!r.clip) {
    add('(no clip loaded)');
  } else {
    const c = r.clip;
    add(`File: ${c.fileName} (${formatMb(c.fileBytes)})`);
    add(`Container: ${c.container}`);
    add(`Codec: ${c.codec} (${c.codecString}), browser can decode: ${c.canDecode ? 'yes' : 'NO'}`);
    add(`Coded size: ${c.codedWidth}x${c.codedHeight}, rotation ${c.rotation}°, shown as ${c.displayWidth}x${c.displayHeight}`);
    add(`Duration: ${c.durationS.toFixed(3)} s`);
    add(`Frame rate (estimated from packets): ${c.frameRate === null ? 'unknown' : c.frameRate.toFixed(2)}`);
  }
  add(`Open file and read metadata: ${r.openMs === null ? '-' : formatMs(r.openMs)}`);
  add(`First frame on screen: ${r.firstFrameMs === null ? '-' : formatMs(r.firstFrameMs)}`);
  add();
  add('## Random seek (50 seeded random times, decode + draw)');
  if (!r.seek) {
    add('(not run yet)');
  } else {
    add(`mean ${formatMs(r.seek.mean)}, median ${formatMs(r.seek.median)}, p95 ${formatMs(r.seek.p95)}, max ${formatMs(r.seek.max)}`);
    add(`Wrong frames: ${r.seekWrongFrames ?? '-'} of ${r.seek.count}`);
  }
  add();
  add('## Sequential decode (5 s of wall time, decode + draw every frame)');
  if (!r.sequential) {
    add('(not run yet)');
  } else {
    add(`${r.sequential.frames} frames in ${r.sequential.seconds.toFixed(2)} s = ${r.sequential.fps.toFixed(1)} fps`);
  }
  add();
  add('## Fast scrub (slider input every 16 ms, newest request wins)');
  if (!r.scrub) {
    add('(not run yet)');
  } else {
    const s = r.scrub;
    add(`Inputs: ${s.inputs}, frames drawn: ${s.draws}, inputs skipped: ${s.skipped}`);
    add(`Input-to-screen latency: mean ${formatMs(s.latency.mean)}, p95 ${formatMs(s.latency.p95)}, max ${formatMs(s.latency.max)}`);
    add(`Wrong frames drawn: ${s.wrongFrames}`);
    add(`Settle time after last input: ${formatMs(s.settleMs)}; final frame matches slider: ${s.finalMatches ? 'yes' : 'NO'}`);
  }
  add();
  add('## Memory (JS heap only; decoder and GPU memory are not exposed to pages)');
  if (r.memory.length === 0) add('(no readings)');
  for (const m of r.memory) add(`${m.label}: ${formatMb(m.jsHeapBytes)}`);
  if (r.notes.length > 0) {
    add();
    add('## Notes');
    for (const n of r.notes) add(`- ${n}`);
  }
  return lines.join('\n');
}

/**
 * Focus point after dragging the picture by (dx, dy) output pixels from `start`.
 * The picture follows the pointer, so the focus moves the opposite way. The result is
 * clamped to the range where the crop can still move, so dragging back responds at once.
 */
export function panFocus(
  start: { x: number; y: number },
  dx: number,
  dy: number,
  srcWidth: number,
  srcHeight: number,
  outW: number = OUT_WIDTH,
  outH: number = OUT_HEIGHT,
): { x: number; y: number } {
  const { width, height } = coverPlacement(srcWidth, srcHeight, 0.5, 0.5, outW, outH);
  const halfX = outW / 2 / width;
  const halfY = outH / 2 / height;
  return {
    x: clamp(start.x - dx / width, halfX, 1 - halfX),
    y: clamp(start.y - dy / height, halfY, 1 - halfY),
  };
}
