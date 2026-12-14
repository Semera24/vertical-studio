import { describe, expect, it } from 'vitest';
import { coverPlacement, formatS2Report, panFocus, rotatedSize, seededTimes, stats } from '../spikes/s2-decode/src/util';

describe('S2 helpers', () => {
  it('rotation 90/270 swaps width and height', () => {
    expect(rotatedSize(3840, 2160, 90)).toEqual({ width: 2160, height: 3840 });
    expect(rotatedSize(3840, 2160, 270)).toEqual({ width: 2160, height: 3840 });
    expect(rotatedSize(1920, 1080, 0)).toEqual({ width: 1920, height: 1080 });
    expect(rotatedSize(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 });
  });

  it('cover always fills the 1080x1920 frame', () => {
    for (const [w, h] of [[1920, 1080], [2160, 3840], [1080, 1920], [4000, 3000]] as const) {
      for (const fx of [0, 0.3, 0.5, 1]) {
        const p = coverPlacement(w, h, fx, 0.5);
        expect(p.x).toBeLessThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(0);
        expect(p.x + p.width).toBeGreaterThanOrEqual(1080 - 1e-9);
        expect(p.y + p.height).toBeGreaterThanOrEqual(1920 - 1e-9);
      }
    }
  });

  it('landscape 1080p: focus point slides the crop and stops at the edges', () => {
    const centre = coverPlacement(1920, 1080, 0.5, 0.5);
    expect(centre.scale).toBeCloseTo(1920 / 1080);
    expect(centre.height).toBeCloseTo(1920);
    expect(centre.x).toBeCloseTo(540 - centre.width / 2);
    expect(coverPlacement(1920, 1080, 0, 0.5).x).toBe(0); // left edge
    expect(coverPlacement(1920, 1080, 1, 0.5).x).toBeCloseTo(1080 - centre.width); // right edge
    expect(coverPlacement(1920, 1080, 0.5, 0).y).toBe(0); // no vertical slack
  });

  it('a 9:16 source fills exactly, so the focus point has no effect', () => {
    const p = coverPlacement(2160, 3840, 0.1, 0.9);
    expect(p).toEqual({ scale: 0.5, x: 0, y: 0, width: 1080, height: 1920 });
  });

  it('seeded random times are deterministic and in range', () => {
    const a = seededTimes(50, 60);
    expect(a).toEqual(seededTimes(50, 60));
    expect(a).toHaveLength(50);
    for (const t of a) {
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(60);
    }
    expect(new Set(a).size).toBe(50);
  });

  it('stats', () => {
    expect(stats([])).toEqual({ count: 0, mean: 0, median: 0, p95: 0, max: 0 });
    const s = stats([5, 1, 3, 2, 4]);
    expect(s.mean).toBe(3);
    expect(s.median).toBe(3);
    expect(s.max).toBe(5);
  });

  it('report shows "not available" for missing memory and "not run yet" for missing tests', () => {
    const text = formatS2Report({
      userAgent: 'UA',
      hardwareConcurrency: 8,
      deviceMemoryGb: undefined,
      clip: null,
      openMs: null,
      firstFrameMs: null,
      seek: null,
      seekWrongFrames: null,
      sequential: null,
      scrub: null,
      memory: [{ label: 'Before loading clip', jsHeapBytes: undefined }],
      notes: [],
    });
    expect(text).toContain('navigator.deviceMemory: not available');
    expect(text).toContain('Before loading clip: not available');
    expect(text.match(/\(not run yet\)/g)).toHaveLength(3);
  });
});

describe('panFocus', () => {
  it('dragging the picture right moves the crop left, and stops at the edge', () => {
    const p = coverPlacement(1920, 1080, 0.5, 0.5); // width 3413.3 output px
    const moved = panFocus({ x: 0.5, y: 0.5 }, 300, 0, 1920, 1080);
    expect(moved.x).toBeCloseTo(0.5 - 300 / p.width);
    expect(moved.y).toBe(0.5); // no vertical slack on a landscape clip
    const far = panFocus({ x: 0.5, y: 0.5 }, 100_000, 0, 1920, 1080);
    expect(coverPlacement(1920, 1080, far.x, far.y).x).toBe(0); // left edge showing
    // Dragging back responds immediately because the focus was clamped, not left at 0.
    const back = panFocus(far, -10, 0, 1920, 1080);
    expect(back.x).toBeGreaterThan(far.x);
  });
});
