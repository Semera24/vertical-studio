import { describe, expect, it } from 'vitest';
import {
  encoderCandidates,
  exportFileName,
  formatBytes,
  formatReport,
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

  it('report includes machine info, probes, export and benchmark', () => {
    const [first] = encoderCandidates();
    if (!first) throw new Error('no candidates');
    const report = formatReport({
      userAgent: 'TestAgent/1.0',
      hardwareConcurrency: 16,
      deviceMemoryGb: undefined,
      probes: [
        { candidate: first, supported: true },
        { candidate: { ...first, hardwareAcceleration: 'prefer-software' }, supported: false },
      ],
      exportSummary: { candidate: first, decoderCodec: 'avc1.640028', encodeMs: 1690, totalMs: 1700, bytes: 1734782 },
      benchmark: [
        { hardwareAcceleration: 'prefer-hardware', codec: 'avc1.640028', result: { encodeMs: 1500, bytes: 1_700_000, decoderCodec: 'avc1.640028' } },
        { hardwareAcceleration: 'prefer-software', codec: 'avc1.640028', result: 'not supported' },
      ],
    });
    expect(report).toContain('User agent: TestAgent/1.0');
    expect(report).toContain('navigator.hardwareConcurrency: 16');
    expect(report).toContain('navigator.deviceMemory: not available');
    expect(report).toContain('avc1.640028 (H.264 High, level 4.0) prefer-hardware: supported');
    expect(report).toContain('prefer-software: not supported');
    expect(report).toContain('Setting used: avc1.640028 (H.264 High, level 4.0), hardwareAcceleration=prefer-hardware');
    expect(report).toContain('Encode + mux time: 1.69 s');
    expect(report).toContain('File size: 1.65 MB (1734782 bytes)');
    expect(report).toContain('| prefer-hardware | avc1.640028 | 1.50 s | 1.62 MB | avc1.640028 |');
    expect(report).toContain('| prefer-software | avc1.640028 | not supported | - | - |');
  });

  it('report says when nothing has run yet', () => {
    const report = formatReport({
      userAgent: 'x',
      hardwareConcurrency: undefined,
      deviceMemoryGb: 8,
      probes: [],
      exportSummary: null,
      benchmark: [],
    });
    expect(report).toContain('navigator.deviceMemory: 8 GB');
    expect(report.match(/\(not run yet\)/g)).toHaveLength(3);
  });

  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.00 MB');
  });
});
