import { describe, expect, it } from 'vitest';
import { formatS3Report, syncVerdict } from '../spikes/s3-audio/src/report';
import {
  addClick,
  exportDurationS,
  findClickTime,
  frameAt,
  makeTestMusic,
  meanLuma,
  pickFlashFrame,
} from '../spikes/s3-audio/src/util';
import { DEFAULT_DUCKING } from '../src/media/audio-ducking';

const SR = 48_000;

describe('S3 helpers', () => {
  it('puts the flash at frame 30 for t = 1.000 s at 30 fps', () => {
    expect(frameAt(1, 30)).toBe(30);
  });

  it('clamps the file-mode length to 5–30 s', () => {
    expect(exportDurationS(2)).toBe(5);
    expect(exportDurationS(12.5)).toBe(12.5);
    expect(exportDurationS(90)).toBe(30);
  });

  it('finds a click on top of music within 1 ms', () => {
    const [left] = makeTestMusic(SR, 1);
    addClick(left, SR, 0.4321);
    // Pretend the slice starts at 0.5 s in the file.
    expect(findClickTime(left, SR, 0.5)).toBeCloseTo(0.9321, 3);
  });

  it('picks the white frame and ignores dark ones', () => {
    expect(pickFlashFrame([{ timestampS: 0.9667, meanLuma: 40 }, { timestampS: 1, meanLuma: 255 }])?.timestampS).toBe(1);
    expect(pickFlashFrame([{ timestampS: 1, meanLuma: 90 }])).toBeNull();
  });

  it('computes mean luma of RGBA', () => {
    expect(meanLuma(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))).toBeCloseTo(127.5, 1);
  });

  it('passes within 40 ms and fails beyond', () => {
    const base = { audioStartS: 0, videoStartS: 0 };
    expect(syncVerdict({ ...base, clickS: 1.021, flashS: 1 }).text).toMatch(/^PASS: sound \+21\.0 ms/);
    expect(syncVerdict({ ...base, clickS: 0.95, flashS: 1 }).text).toMatch(/^FAIL: sound -50\.0 ms/);
    expect(syncVerdict({ ...base, clickS: null, flashS: 1 }).offsetMs).toBeNull();
  });

  it('formats a report with every section', () => {
    const text = formatS3Report({
      userAgent: 'UA',
      aacConfigText: '{}',
      aacSupported: true,
      ducking: DEFAULT_DUCKING,
      exportResult: null,
      sync: null,
      levels: [{ name: 'Voice', peakDb: -6, rmsDb: -Infinity }],
    });
    expect(text).toContain('## AAC support\nAudioEncoder.isConfigSupported({}):\nsupported');
    expect(text).toContain('depth 12 dB');
    expect(text).toContain('Voice: peak -6.0 dBFS, RMS -inf dBFS');
  });
});
