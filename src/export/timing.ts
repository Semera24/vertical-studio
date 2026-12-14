// Frame timing shared by every exporter. Pure, no browser APIs.

/** Timestamp of a frame in microseconds, as WebCodecs expects. Integer, no drift. */
export function frameTimestampUs(frameIndex: number, fps: number): number {
  return Math.round((frameIndex * 1_000_000) / fps);
}

/** Duration of a frame in microseconds. Uses the gap to the next timestamp so the sum is exact. */
export function frameDurationUs(frameIndex: number, fps: number): number {
  return frameTimestampUs(frameIndex + 1, fps) - frameTimestampUs(frameIndex, fps);
}

/** Timestamp in microseconds of a sample offset at a given sample rate. */
export function sampleTimestampUs(sampleOffset: number, sampleRate: number): number {
  return Math.round((sampleOffset * 1_000_000) / sampleRate);
}
