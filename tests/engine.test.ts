import { describe, expect, it } from 'vitest';
import {
  createRunner,
  EASINGS,
  easeOutBack,
  frameAtTime,
  frameCount,
  keyframes,
  OVERSHOOTING_EASINGS,
  progress,
  randomAt,
  rectInside,
  SAFE_ZONE_IDS,
  SAFE_ZONE_PRESETS,
  SAFE_ZONE_SOURCE,
  rectIsSafe,
  safeRect,
  seededRandom,
  tween,
  type DrawContext,
  type Scene,
} from '../src/engine';
import { easeInOutCubic, isEasingName } from '../src/engine/easing';
import { logHash, RecordingContext } from './helpers/recording-ctx';

describe('easing', () => {
  for (const [name, ease] of Object.entries(EASINGS)) {
    it(`${name} starts at 0 and ends at 1, and clamps outside 0..1`, () => {
      expect(ease(0)).toBe(0);
      expect(ease(1)).toBe(1);
      expect(ease(-0.5)).toBe(0);
      expect(ease(1.5)).toBe(1);
    });
  }

  const monotonic = Object.entries(EASINGS).filter(([name]) => !isEasingName(name) || !OVERSHOOTING_EASINGS.includes(name));
  for (const [name, ease] of monotonic) {
    it(`${name} never goes backwards and stays in 0..1`, () => {
      let prev = 0;
      for (let i = 0; i <= 1000; i++) {
        const v = ease(i / 1000);
        expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        prev = v;
      }
    });
  }

  it('easeOutBack overshoots past 1', () => {
    let max = 0;
    for (let i = 0; i <= 100; i++) max = Math.max(max, easeOutBack(i / 100));
    expect(max).toBeGreaterThan(1.05);
  });
});

describe('tween', () => {
  it('holds before the start, eases between, holds after the end', () => {
    const spec = { from: 100, to: 300, start: 1, duration: 2 };
    expect(tween(0, spec)).toBe(100);
    expect(tween(2, spec)).toBe(200);
    expect(tween(5, spec)).toBe(300);
    expect(tween(2, { ...spec, ease: easeInOutCubic })).toBe(200);
  });

  it('handles zero duration as a jump', () => {
    expect(progress(0.99, 1, 0)).toBe(0);
    expect(progress(1, 1, 0)).toBe(1);
  });

  it('interpolates keyframes', () => {
    const frames = [
      { t: 0, value: 0 },
      { t: 1, value: 10 },
      { t: 3, value: -10 },
    ];
    expect(keyframes(-1, frames)).toBe(0);
    expect(keyframes(0.5, frames)).toBe(5);
    expect(keyframes(2, frames)).toBe(0);
    expect(keyframes(9, frames)).toBe(-10);
    expect(() => keyframes(0, [])).toThrow();
  });

  it('seeded random repeats for the same seed', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
    expect(randomAt(7, 3)).toBe(randomAt(7, 3));
    expect(randomAt(7, 3)).not.toBe(randomAt(7, 4));
  });
});

describe('runner', () => {
  const timeline = { fps: 30, durationS: 5 };

  it('counts frames and maps time both ways', () => {
    expect(frameCount(timeline)).toBe(150);
    expect(frameAtTime(1, timeline)).toBe(30);
    expect(frameAtTime(0.999, timeline)).toBe(29);
    expect(frameAtTime(99, timeline)).toBe(149);
    expect(frameAtTime(-1, timeline)).toBe(0);
  });

  it('rejects frames outside the timeline and bad timelines', () => {
    const runner = createRunner(testScene, { title: 'x' }, timeline);
    const ctx = new RecordingContext();
    expect(() => runner.draw(ctx, 150)).toThrow(RangeError);
    expect(() => runner.draw(ctx, -1)).toThrow(RangeError);
    expect(() => runner.draw(ctx, 1.5)).toThrow(RangeError);
    expect(() => createRunner(testScene, { title: 'x' }, { fps: 0, durationS: 5 })).toThrow();
  });

  function drawLog(index: number, runner = createRunner(testScene, { title: 'ቡና 120 ብር' }, timeline)): string {
    const ctx = new RecordingContext();
    runner.draw(ctx, index);
    return logHash(ctx.log);
  }

  it('draws frame 45 identically twice', () => {
    expect(drawLog(45)).toBe(drawLog(45));
  });

  it('draws frame 45 the same after drawing frame 90 first', () => {
    const runner = createRunner(testScene, { title: 'ቡና 120 ብር' }, timeline);
    const first = drawLog(45, runner);
    drawLog(90, runner);
    expect(drawLog(45, runner)).toBe(first);
  });

  it('draws different frames differently (the check is not trivially true)', () => {
    expect(drawLog(45)).not.toBe(drawLog(46));
  });

  it('the recorder catches a scene that keeps state between frames', () => {
    let calls = 0;
    const leaky: Scene<null> = {
      id: 'leaky',
      render(ctx: DrawContext) {
        calls++;
        ctx.fillRect(calls, 0, 1, 1);
      },
    };
    const runner = createRunner(leaky, null, timeline);
    const a = new RecordingContext();
    runner.draw(a, 45);
    const b = new RecordingContext();
    runner.draw(b, 45);
    expect(logHash(a.log)).not.toBe(logHash(b.log));
  });
});

describe('safe zones', () => {
  it('record where the numbers come from', () => {
    expect(SAFE_ZONE_SOURCE).toContain('not official pixel values');
    expect(SAFE_ZONE_SOURCE).toContain('2026-12-15');
  });

  it('the universal rect fits inside every preset and clears the TikTok rail', () => {
    const universal = safeRect('universal');
    for (const id of SAFE_ZONE_IDS) {
      expect(rectInside(universal, safeRect(id))).toBe(true);
      expect(rectIsSafe(universal, id)).toBe(true);
    }
  });

  it('every preset rect is inside the frame', () => {
    for (const id of SAFE_ZONE_IDS) {
      const r = safeRect(id);
      expect(r.width).toBeGreaterThan(0);
      expect(r.height).toBeGreaterThan(0);
      expect(rectInside(r, { x: 0, y: 0, width: 1080, height: 1920 })).toBe(true);
      expect(SAFE_ZONE_PRESETS[id].margins.bottom).toBeGreaterThanOrEqual(SAFE_ZONE_PRESETS[id].margins.top);
    }
  });
});

// A scene using tweens, keyframes, gradients, text and seeded random.
const testScene: Scene<{ title: string }> = {
  id: 'engine-test',
  render(ctx, t, inputs) {
    const g = ctx.createLinearGradient(0, 0, 0, 1920);
    g.addColorStop(0, '#203040');
    g.addColorStop(1, '#102030');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1080, 1920);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = `hsl(${Math.round(randomAt(1, i) * 360)}, 60%, 50%)`;
      ctx.fillRect(randomAt(2, i) * 1000, tween(t, { from: 0, to: 1800, start: i * 0.2, duration: 3 }), 40, 40);
    }
    ctx.save();
    ctx.globalAlpha = keyframes(t, [
      { t: 0, value: 0 },
      { t: 1, value: 1, ease: easeInOutCubic },
    ]);
    ctx.font = 'bold 80px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(inputs.title, 540 - ctx.measureText(inputs.title).width / 2, 960);
    ctx.restore();
  },
};
