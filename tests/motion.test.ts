import { describe, expect, it } from 'vitest';
import { rectInside } from '../src/engine/safe-zones';
import {
  CAMERA_IDS,
  cameraSource,
  cameraState,
  drawTextIn,
  drawTransition,
  TEXT_ANIM_IDS,
  textUnits,
  TRANSITION_IDS,
  TRANSITIONS,
  transitionState,
  unitStates,
  type LayerState,
} from '../src/motion';
import { RecordingContext } from './helpers/recording-ctx';

const W = 1080;
const H = 1920;

/** True when the layer covers the whole frame unchanged. */
function fullyShown(l: LayerState): boolean {
  return l.visible && l.alpha === 1 && l.dx === 0 && l.dy === 0 && l.scale === 1 && (l.clip === null || (l.clip.width === W && l.clip.height === H));
}
function gone(l: LayerState): boolean {
  return !l.visible || l.alpha === 0;
}

describe('transitions', () => {
  for (const id of TRANSITION_IDS) {
    it(`${id}: p=0 shows only A, p=1 shows only B`, () => {
      const start = transitionState(id, 0);
      expect(fullyShown(start.a)).toBe(true);
      expect(gone(start.b)).toBe(true);
      const end = transitionState(id, 1);
      expect(gone(end.a)).toBe(true);
      expect(fullyShown(end.b)).toBe(true);
    });

    it(`${id}: clamps progress outside 0..1`, () => {
      expect(transitionState(id, -1)).toEqual(transitionState(id, 0));
      expect(transitionState(id, 2)).toEqual(transitionState(id, 1));
    });
  }

  it('every transition is listed with a duration inside 0.2–0.6 s', () => {
    expect(TRANSITIONS.map((t) => t.id)).toEqual([...TRANSITION_IDS]);
    for (const t of TRANSITIONS) {
      expect(t.minDuration).toBeGreaterThanOrEqual(0.2);
      expect(t.maxDuration).toBeLessThanOrEqual(0.6);
      expect(t.defaultDuration).toBeGreaterThanOrEqual(t.minDuration);
      expect(t.defaultDuration).toBeLessThanOrEqual(t.maxDuration);
    }
  });

  it('slides move the pictures the named way, and B enters from the opposite side', () => {
    const mid = (id: (typeof TRANSITION_IDS)[number]) => transitionState(id, 0.5);
    expect(mid('slide-up').a.dy).toBeLessThan(0);
    expect(mid('slide-up').b.dy).toBeGreaterThan(0);
    expect(mid('slide-down').a.dy).toBeGreaterThan(0);
    expect(mid('slide-left').a.dx).toBeLessThan(0);
    expect(mid('slide-left').b.dx).toBeGreaterThan(0);
    expect(mid('slide-right').a.dx).toBeGreaterThan(0);
    // The two pictures stay joined edge to edge.
    for (const id of ['slide-up', 'slide-down', 'slide-left', 'slide-right'] as const) {
      const s = transitionState(id, 0.37);
      expect(Math.abs(s.a.dx - s.b.dx) + Math.abs(s.a.dy - s.b.dy)).toBeCloseTo(id.endsWith('up') || id.endsWith('down') ? H : W, 6);
    }
  });

  it('crossfade raises B steadily while A stays opaque', () => {
    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const s = transitionState('crossfade', i / 20);
      expect(s.b.alpha).toBeGreaterThanOrEqual(prev);
      prev = s.b.alpha;
      if (i < 20) expect(s.a.alpha).toBe(1);
    }
  });

  it('wipe reveals more of B as p grows, in each direction', () => {
    for (const dir of ['left', 'right', 'up', 'down'] as const) {
      let prev = -1;
      for (let i = 0; i <= 10; i++) {
        const clip = transitionState('wipe', i / 10, { wipeDirection: dir }).b.clip;
        const area = clip ? clip.width * clip.height : 0;
        expect(area).toBeGreaterThanOrEqual(prev);
        if (clip) expect(rectInside(clip, { x: 0, y: 0, width: W, height: H })).toBe(true);
        prev = area;
      }
    }
  });

  it('cut switches in the middle', () => {
    expect(transitionState('cut', 0.49).a.visible).toBe(true);
    expect(transitionState('cut', 0.5).b.visible).toBe(true);
  });

  it('zoom-push draws B underneath A', () => {
    const ctx = new RecordingContext();
    const order: string[] = [];
    drawTransition(ctx, 'zoom-push', 0.5, () => order.push('a'), () => order.push('b'));
    expect(order).toEqual(['b', 'a']);
    const ctx2 = new RecordingContext();
    const order2: string[] = [];
    drawTransition(ctx2, 'crossfade', 0.5, () => order2.push('a'), () => order2.push('b'));
    expect(order2).toEqual(['a', 'b']);
  });
});

describe('text animations', () => {
  for (const id of TEXT_ANIM_IDS) {
    it(`${id}: nothing visible at p=0, everything fully visible at p=1`, () => {
      const n = textUnits(id, 'Selam Cafe opens').length;
      for (const s of unitStates(id, 0, n)) expect(s.alpha === 0 || s.scale === 0).toBe(true);
      for (const s of unitStates(id, 1, n)) {
        expect(s.alpha).toBe(1);
        expect(s.dy).toBeCloseTo(0, 10);
        expect(s.scale).toBeCloseTo(1, 10);
      }
    });
  }

  it('typewriter counts Amharic graphemes, not UTF-16 units', () => {
    expect(textUnits('typewriter', 'ቡና')).toEqual(['ቡ', 'ና']);
    const states = unitStates('typewriter', 0.5, 4);
    expect(states.map((s) => s.alpha)).toEqual([1, 1, 0, 0]);
  });

  it('typewriter shows units in order and never hides one again', () => {
    const n = 12;
    let prevShown = 0;
    for (let i = 0; i <= 100; i++) {
      const shown = unitStates('typewriter', i / 100, n).filter((s) => s.alpha === 1).length;
      expect(shown).toBeGreaterThanOrEqual(prevShown);
      prevShown = shown;
    }
  });

  it('word-pop splits Amharic words with their punctuation and pops them in order', () => {
    expect(textUnits('word-pop', 'ሰላም ካፌ፤ ቡና።')).toEqual(['ሰላም ', 'ካፌ፤ ', 'ቡና።']);
    const states = unitStates('word-pop', 0.3, 3);
    expect(states[0]?.alpha ?? 0).toBeGreaterThan(states[1]?.alpha ?? 0);
    expect(states[2]?.alpha).toBe(0);
  });

  it('scale-bounce overshoots', () => {
    const max = Math.max(...Array.from({ length: 101 }, (_, i) => unitStates('scale-bounce', i / 100, 1)[0]?.scale ?? 0));
    expect(max).toBeGreaterThan(1.05);
  });

  it('drawTextIn draws every unit at p=1 and balances save/restore', () => {
    for (const id of TEXT_ANIM_IDS) {
      const ctx = new RecordingContext();
      drawTextIn(ctx, id, 1, 'ሰላም ካፌ', 540, 960, 80, (px) => `700 ${px}px sans-serif`);
      const drawn = ctx.log.filter((l) => l.startsWith('fillText')).length;
      expect(drawn).toBe(textUnits(id, 'ሰላም ካፌ').length);
      expect(ctx.log.filter((l) => l.startsWith('save(')).length).toBe(ctx.log.filter((l) => l.startsWith('restore(')).length);
    }
  });
});

describe('camera moves', () => {
  const src = { w: 4032, h: 3024 }; // a phone photo, landscape

  for (const id of CAMERA_IDS) {
    it(`${id}: the crop always stays inside the photo`, () => {
      for (let i = 0; i <= 20; i++) {
        const r = cameraSource(id, i / 20, src.w, src.h, W, H);
        expect(rectInside(r, { x: 0, y: 0, width: src.w, height: src.h })).toBe(true);
        expect(r.width / r.height).toBeCloseTo(W / H, 6);
      }
    });
  }

  it('zoom in crops tighter over time, zoom out the reverse', () => {
    const a = cameraSource('zoom-in', 0, src.w, src.h, W, H).width;
    const b = cameraSource('zoom-in', 1, src.w, src.h, W, H).width;
    expect(b).toBeLessThan(a);
    expect(cameraState('zoom-out', 0).zoom).toBeCloseTo(cameraState('zoom-in', 1).zoom, 10);
  });

  it('pan right moves the view right, pan left moves it left', () => {
    const r0 = cameraSource('pan-right', 0, src.w, src.h, W, H).x;
    const r1 = cameraSource('pan-right', 1, src.w, src.h, W, H).x;
    expect(r1).toBeGreaterThan(r0);
    const l0 = cameraSource('pan-left', 0, src.w, src.h, W, H).x;
    const l1 = cameraSource('pan-left', 1, src.w, src.h, W, H).x;
    expect(l1).toBeLessThan(l0);
  });
});
