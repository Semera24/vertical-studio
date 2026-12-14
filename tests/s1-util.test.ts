import { describe, expect, it } from 'vitest';
import {
  encoderCandidates,
  exportFileName,
  formatBytes,
  frameDurationUs,
  frameTimestampUs,
} from '../spikes/s1-export/src/util';

describe('S1 helpers', () => {
  it('frame timestamps are integers and durations add up to exactly 5 s', () => {
    let total = 0;
    for (let i = 0; i < 150; i++) {
      expect(Number.isInteger(frameTimestampUs(i))).toBe(true);
      total += frameDurationUs(i);
    }
    expect(frameTimestampUs(0)).toBe(0);
    expect(frameTimestampUs(150)).toBe(5_000_000);
    expect(total).toBe(5_000_000);
  });

  it('probes High profile codecs, hardware first', () => {
    const candidates = encoderCandidates();
    expect(candidates[0]).toEqual({
      codec: 'avc1.640028',
      label: 'H.264 High, level 4.0',
      hardwareAcceleration: 'prefer-hardware',
    });
    for (const c of candidates) expect(c.codec.startsWith('avc1.64')).toBe(true);
  });

  it('file names have no characters Windows rejects', () => {
    const name = exportFileName(new Date(2026, 11, 14, 9, 5, 3));
    expect(name).toBe('s1-export-20261214-090503.mp4');
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
  });

  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.00 MB');
  });
});
