// Pure helpers for the S1 spike. Kept free of browser APIs so Vitest can test them.

export const FPS = 30;
export const BITRATE = 8_000_000;
export const KEYFRAME_EVERY_FRAMES = 60; // one key frame every 2 s

export type HardwareAcceleration = 'prefer-hardware' | 'no-preference' | 'prefer-software';

export interface EncoderCandidate {
  codec: string;
  label: string;
  hardwareAcceleration: HardwareAcceleration;
}

// H.264 High profile (0x64). Level 4.0 (0x28) is the lowest level that fits
// 1080x1920 at 30 fps (8160 macroblocks per frame, limit 8192); 4.2 (0x2a) is
// a fallback in case an encoder rejects 4.0.
const HIGH_PROFILE_CODECS: ReadonlyArray<{ codec: string; label: string }> = [
  { codec: 'avc1.640028', label: 'H.264 High, level 4.0' },
  { codec: 'avc1.64002a', label: 'H.264 High, level 4.2' },
];

const ACCELERATION_ORDER: readonly HardwareAcceleration[] = [
  'prefer-hardware',
  'no-preference',
  'prefer-software',
];

/** Every config to probe, in order of preference. */
export function encoderCandidates(): EncoderCandidate[] {
  const out: EncoderCandidate[] = [];
  for (const { codec, label } of HIGH_PROFILE_CODECS) {
    for (const hardwareAcceleration of ACCELERATION_ORDER) {
      out.push({ codec, label, hardwareAcceleration });
    }
  }
  return out;
}

/** Timestamp of a frame in microseconds, as WebCodecs expects. Integer, no drift. */
export function frameTimestampUs(frameIndex: number, fps: number = FPS): number {
  return Math.round((frameIndex * 1_000_000) / fps);
}

/** Duration of a frame in microseconds. Uses the gap to the next timestamp so the sum is exact. */
export function frameDurationUs(frameIndex: number, fps: number = FPS): number {
  return frameTimestampUs(frameIndex + 1, fps) - frameTimestampUs(frameIndex, fps);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** A file name that is valid on Windows and macOS (no colons or slashes). */
export function exportFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `s1-export-${stamp}.mp4`;
}
