// Level measurement in dBFS. Pure; works on plain Float32Arrays (one per channel).

/** Linear amplitude to dB. Zero becomes -Infinity. */
export function toDb(linear: number): number {
  return linear > 0 ? 20 * Math.log10(linear) : -Infinity;
}

/** dB to linear amplitude. */
export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/** Highest absolute sample over all channels, in dBFS (0 dBFS = full scale 1.0). */
export function peakDbfs(channels: readonly Float32Array[]): number {
  let peak = 0;
  for (const data of channels) {
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i] ?? 0);
      if (v > peak) peak = v;
    }
  }
  return toDb(peak);
}

/**
 * RMS over all channels and samples, in dBFS. A full-scale sine reads about
 * -3.01 dBFS here (no +3 dB "AES-17" correction).
 */
export function rmsDbfs(channels: readonly Float32Array[]): number {
  let sum = 0;
  let count = 0;
  for (const data of channels) {
    for (let i = 0; i < data.length; i++) {
      const v = data[i] ?? 0;
      sum += v * v;
    }
    count += data.length;
  }
  return count === 0 ? -Infinity : toDb(Math.sqrt(sum / count));
}

/** "-12.3 dBFS", or "-inf dBFS" for silence. */
export function formatDbfs(db: number): string {
  return Number.isFinite(db) ? `${db.toFixed(1)} dBFS` : '-inf dBFS';
}
