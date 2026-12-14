// Pure helpers for the S3 audio spike. No browser APIs, so Vitest can test them.

export const SAMPLE_RATE = 48_000;
/** The flash frame and the test click both sit exactly here. */
export const SYNC_TIME_S = 1;
export const SYNC_PASS_MS = 40;
export const TEST_DURATION_S = 5;
/** File mode: the video lasts as long as the voice, but at least this... */
export const MIN_DURATION_S = 5;
/** ...and at most this. Spike assumption, see docs/questions.md. */
export const MAX_DURATION_S = 30;

/** Video length for file mode: the voice length, clamped. */
export function exportDurationS(voiceDurationS: number): number {
  return Math.min(MAX_DURATION_S, Math.max(MIN_DURATION_S, voiceDurationS));
}

/** Frame index that starts at `timeS`. 1.000 s at 30 fps is frame 30. */
export function frameAt(timeS: number, fps: number): number {
  return Math.round(timeS * fps);
}

/** Speech-like test "voice": a buzzy 160 Hz tone in bursts, 10 ms fades. Mono. */
export const TEST_VOICE_SEGMENTS: ReadonlyArray<readonly [number, number]> = [
  [1.5, 2.5],
  [3.0, 4.2],
];

export function makeTestVoice(sampleRate: number, durationS: number): Float32Array {
  const out = new Float32Array(Math.round(sampleRate * durationS));
  const fade = 0.01;
  for (const [start, end] of TEST_VOICE_SEGMENTS) {
    const a = Math.round(start * sampleRate);
    const b = Math.min(out.length, Math.round(end * sampleRate));
    for (let i = a; i < b; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, (t - start) / fade, (end - t) / fade);
      // Fundamental plus harmonics, with a 4 Hz "syllable" wobble.
      const syll = 0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t);
      const f = 160;
      const s =
        0.5 * Math.sin(2 * Math.PI * f * t) +
        0.25 * Math.sin(2 * Math.PI * 2 * f * t) +
        0.12 * Math.sin(2 * Math.PI * 3 * f * t);
      out[i] = 0.5 * env * syll * s;
    }
  }
  return out;
}

/** Test "music": a steady A-minor chord, slightly different left and right. Stereo. */
export function makeTestMusic(sampleRate: number, durationS: number): [Float32Array, Float32Array] {
  const n = Math.round(sampleRate * durationS);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const notes = [220, 261.63, 329.63];
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let l = 0;
    let r = 0;
    for (const [k, f] of notes.entries()) {
      l += Math.sin(2 * Math.PI * f * t + k);
      r += Math.sin(2 * Math.PI * f * 1.002 * t + 2 * k);
    }
    left[i] = 0.1 * l;
    right[i] = 0.1 * r;
  }
  return [left, right];
}

/** Click length: 4 ms. Its centre is the sync point. */
export const CLICK_MS = 4;

/**
 * A 4 ms Hann-windowed 3 kHz burst, peak 0.5 (so the mix stays below 0 dBFS), whose centre is exactly at
 * `atS`. Added on top of the mix (not ducked).
 */
export function addClick(data: Float32Array, sampleRate: number, atS: number): void {
  const half = Math.round((sampleRate * CLICK_MS) / 2000);
  const centre = Math.round(atS * sampleRate);
  for (let k = -half; k <= half; k++) {
    const i = centre + k;
    if (i < 0 || i >= data.length) continue;
    const w = 0.5 * (1 + Math.cos((Math.PI * k) / half));
    data[i] = (data[i] ?? 0) + 0.5 * w * Math.cos((2 * Math.PI * 3000 * k) / sampleRate);
  }
}

/**
 * Finds the click: high-pass the signal (first difference, which nearly removes
 * the low music), square it, smooth over 2 ms, and take the maximum. Returns the
 * time in seconds; `startS` is the time of data[0].
 */
export function findClickTime(data: Float32Array, sampleRate: number, startS: number): number {
  const n = data.length;
  if (n < 2) return startS;
  const energy = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const d = (data[i] ?? 0) - (data[i - 1] ?? 0);
    energy[i] = d * d;
  }
  const win = Math.max(1, Math.round(sampleRate * 0.002));
  let sum = 0;
  let best = -1;
  let bestIndex = 0;
  for (let i = 0; i < n; i++) {
    sum += energy[i] ?? 0;
    if (i >= win) sum -= energy[i - win] ?? 0;
    if (sum > best) {
      best = sum;
      bestIndex = i;
    }
  }
  // The window ends at bestIndex, so its centre is half a window earlier.
  const centre = bestIndex - (win - 1) / 2;
  return startS + centre / sampleRate;
}

export interface FrameLuma {
  /** Presentation time of the frame in seconds. */
  timestampS: number;
  /** Mean luma 0–255. */
  meanLuma: number;
}

/** The brightest frame if it is clearly a white flash (mean luma ≥ 200), else null. */
export function pickFlashFrame(frames: readonly FrameLuma[]): FrameLuma | null {
  let best: FrameLuma | null = null;
  for (const f of frames) if (!best || f.meanLuma > best.meanLuma) best = f;
  return best && best.meanLuma >= 200 ? best : null;
}

/** Mean Rec. 601 luma of RGBA pixel data. */
export function meanLuma(rgba: Uint8ClampedArray): number {
  let sum = 0;
  const pixels = Math.floor(rgba.length / 4);
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    sum += 0.299 * (rgba[i] ?? 0) + 0.587 * (rgba[i + 1] ?? 0) + 0.114 * (rgba[i + 2] ?? 0);
  }
  return pixels === 0 ? 0 : sum / pixels;
}

/** Click time minus flash time, in ms. Positive means the sound is late. */
export function syncOffsetMs(clickS: number, flashS: number): number {
  return (clickS - flashS) * 1000;
}
