import { describe, expect, it } from 'vitest';
import {
  codedPointToDisplay,
  displayRectToCoded,
  drawFitted,
  drawPart,
  FRAME,
  planFit,
  shownSize,
  type DrawPart,
  type Rotation,
  type SourceGeometry,
} from '../src/engine/autofit';
import type { DrawContext } from '../src/engine/context';
import type { Rect } from '../src/engine/safe-zones';

const ROTATIONS: Rotation[] = [0, 90, 180, 270];

function inside(r: Rect, w: number, h: number): boolean {
  const e = 1e-6;
  return r.x >= -e && r.y >= -e && r.x + r.width <= w + e && r.y + r.height <= h + e && r.width > 0 && r.height > 0;
}

const aspect = (r: Rect) => r.width / r.height;

// A context that only tracks the transform matrix and records drawImage calls,
// so we can check where stored pixels land on the canvas.
type M = [number, number, number, number, number, number]; // a b c d e f
class AffineCtx {
  m: M = [1, 0, 0, 1, 0, 0];
  stack: M[] = [];
  filter = 'none';
  fillStyle = '#000';
  draws: Array<{ m: M; args: number[]; filter: string }> = [];
  fills: Rect[] = [];
  save() { this.stack.push([...this.m]); }
  restore() { this.m = this.stack.pop() ?? [1, 0, 0, 1, 0, 0]; }
  translate(x: number, y: number) { const [a, b, c, d, e, f] = this.m; this.m = [a, b, c, d, a * x + c * y + e, b * x + d * y + f]; }
  rotate(t: number) { const [a, b, c, d, e, f] = this.m; const cs = Math.cos(t), sn = Math.sin(t); this.m = [a * cs + c * sn, b * cs + d * sn, -a * sn + c * cs, -b * sn + d * cs, e, f]; }
  drawImage(_img: unknown, ...args: number[]) { this.draws.push({ m: [...this.m], args, filter: this.filter }); }
  fillRect(x: number, y: number, width: number, height: number) { this.fills.push({ x, y, width, height }); }
}
function apply(m: M, x: number, y: number) { return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }; }
// The fake implements only what drawPart/drawFitted call; it is not a full DrawContext.
function asCtx(c: AffineCtx): DrawContext {
  return c as unknown as DrawContext;
}

/** Where coded pixel (px, py) lands on the canvas for one recorded drawImage. */
function landed(draw: { m: M; args: number[] }, px: number, py: number) {
  const [sx, sy, sw, sh, dx, dy, dw, dh] = draw.args as [number, number, number, number, number, number, number, number];
  return apply(draw.m, dx + ((px - sx) / sw) * dw, dy + ((py - sy) / sh) * dh);
}

describe('auto-fit geometry (Q16)', () => {
  it('rotation swaps the shown size for 90 and 270', () => {
    expect(shownSize({ width: 1920, height: 1080, rotation: 90 })).toEqual({ width: 1080, height: 1920 });
    expect(shownSize({ width: 1920, height: 1080, rotation: 180 })).toEqual({ width: 1920, height: 1080 });
  });

  const sources: Array<[string, SourceGeometry]> = [
    ['landscape 1920x1080', { width: 1920, height: 1080, rotation: 0 }],
    ['portrait 1080x1920', { width: 1080, height: 1920, rotation: 0 }],
    ['square 1440x1440', { width: 1440, height: 1440, rotation: 0 }],
    ['phone 4K stored landscape, rot 90', { width: 3840, height: 2160, rotation: 90 }],
    ['rot 270', { width: 1920, height: 1080, rotation: 270 }],
    ['upside down', { width: 1080, height: 1920, rotation: 180 }],
    ['panorama 12000x1000', { width: 12000, height: 1000, rotation: 0 }],
    ['very tall 300x8000', { width: 300, height: 8000, rotation: 0 }],
    ['tiny 16x9', { width: 16, height: 9, rotation: 0 }],
  ];

  for (const [name, src] of sources) {
    it(`cover: ${name} fills the frame with a 9:16 crop inside the source, for any focus`, () => {
      const shown = shownSize(src);
      for (const fx of [-1, 0, 0.25, 0.5, 1, 2]) {
        for (const fy of [0, 0.5, 1, Number.NaN]) {
          const plan = planFit(src, { focus: { x: fx, y: fy } });
          expect(plan.main.dst).toEqual({ x: 0, y: 0, width: 1080, height: 1920 });
          expect(inside(plan.main.src, shown.width, shown.height), JSON.stringify(plan.main.src)).toBe(true);
          expect(aspect(plan.main.src)).toBeCloseTo(1080 / 1920, 6);
        }
      }
    });

    it(`blur: ${name} is fully visible, centred, with a covering background`, () => {
      const shown = shownSize(src);
      const plan = planFit(src, { mode: 'blur', focus: { x: 1, y: 1 } });
      expect(plan.main.src).toEqual({ x: 0, y: 0, width: shown.width, height: shown.height });
      const d = plan.main.dst;
      expect(inside(d, 1080, 1920)).toBe(true);
      expect(aspect(d)).toBeCloseTo(shown.width / shown.height, 6);
      expect(d.x + d.width / 2).toBeCloseTo(540, 6);
      expect(d.y + d.height / 2).toBeCloseTo(960, 6);
      expect(d.width === 1080 || Math.abs(d.height - 1920) < 1e-6).toBe(true);
      const bg = plan.background;
      expect(bg).toBeDefined();
      if (!bg) return;
      expect(bg.dst.x).toBeLessThan(0);
      expect(bg.dst.x + bg.dst.width).toBeGreaterThan(1080);
      expect(inside(bg.src, shown.width, shown.height)).toBe(true);
      expect(aspect(bg.src)).toBeCloseTo(aspect(bg.dst), 6);
    });
  }

  it('focus moves the crop toward the point of interest and stops at the edges', () => {
    const src: SourceGeometry = { width: 1920, height: 1080, rotation: 0 };
    const left = planFit(src, { focus: { x: 0, y: 0.5 } }).main.src;
    const mid = planFit(src, { focus: { x: 0.5, y: 0.5 } }).main.src;
    const right = planFit(src, { focus: { x: 1, y: 0.5 } }).main.src;
    expect(left.x).toBe(0);
    expect(mid.x).toBeCloseTo((1920 - mid.width) / 2, 6);
    expect(right.x + right.width).toBeCloseTo(1920, 6);
    // A portrait-shaped crop of a landscape source uses the full height.
    expect(mid.height).toBeCloseTo(1080, 6);
    // Focus at 0.3 centres the crop on x = 576 when the edges allow it.
    const third = planFit(src, { focus: { x: 0.3, y: 0.5 } }).main.src;
    expect(third.x + third.width / 2).toBeCloseTo(576, 6);
  });

  it('focus on a rotated source is in shown (display) coordinates', () => {
    const src: SourceGeometry = { width: 3840, height: 2160, rotation: 90 }; // shown 2160x3840 portrait
    const top = planFit(src, { focus: { x: 0.5, y: 0 }, zoom: 1.5 }).main.src;
    const bottom = planFit(src, { focus: { x: 0.5, y: 1 }, zoom: 1.5 }).main.src;
    expect(top.y).toBe(0);
    expect(bottom.y + bottom.height).toBeCloseTo(3840, 6);
  });

  it('zoom crops further in but stays inside the source', () => {
    const src: SourceGeometry = { width: 1080, height: 1920, rotation: 0 };
    const z = planFit(src, { zoom: 2, focus: { x: 1, y: 1 } }).main.src;
    expect(z.width).toBeCloseTo(540, 6);
    expect(inside(z, 1080, 1920)).toBe(true);
    expect(planFit(src, { zoom: 0.5 }).main.src.width).toBeCloseTo(1080, 6); // zoom below 1 is treated as 1
  });

  it('a source with no pixels is a clear error', () => {
    expect(() => planFit({ width: 0, height: 100, rotation: 0 })).toThrow(/no pixels/);
  });
});

describe('rotation mapping and drawing', () => {
  for (const rotation of ROTATIONS) {
    const src: SourceGeometry = { width: 400, height: 300, rotation };

    it(`displayRectToCoded and codedPointToDisplay agree (rotation ${rotation})`, () => {
      const shown = shownSize(src);
      const rect = { x: 50, y: 20, width: 100, height: 60 };
      const coded = displayRectToCoded(rect, src);
      expect(inside(coded, 400, 300)).toBe(true);
      // Every corner of the coded rect lands on a corner of the display rect.
      const corners = [
        [coded.x, coded.y],
        [coded.x + coded.width, coded.y],
        [coded.x, coded.y + coded.height],
        [coded.x + coded.width, coded.y + coded.height],
      ].map(([x, y]) => codedPointToDisplay(x ?? 0, y ?? 0, src));
      const xs = corners.map((c) => c.x).sort((a, b) => a - b);
      const ys = corners.map((c) => c.y).sort((a, b) => a - b);
      expect([xs[0], xs[3], ys[0], ys[3]]).toEqual([50, 150, 20, 80]);
      expect(shown.width * shown.height).toBe(120000);
    });

    it(`drawPart puts every stored pixel where the shown picture has it (rotation ${rotation})`, () => {
      const part: DrawPart = { src: { x: 40, y: 30, width: 120, height: 90 }, dst: { x: 10, y: 20, width: 240, height: 180 } };
      const ctx = new AffineCtx();
      drawPart(asCtx(ctx), {} as CanvasImageSource, src, part);
      const draw = ctx.draws[0];
      expect(draw).toBeDefined();
      if (!draw) return;
      const coded = displayRectToCoded(part.src, src);
      for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.3, 0.7]] as const) {
        const px = coded.x + fx * coded.width;
        const py = coded.y + fy * coded.height;
        const disp = codedPointToDisplay(px, py, src);
        const expected = {
          x: part.dst.x + ((disp.x - part.src.x) / part.src.width) * part.dst.width,
          y: part.dst.y + ((disp.y - part.src.y) / part.src.height) * part.dst.height,
        };
        const got = landed(draw, px, py);
        expect(got.x).toBeCloseTo(expected.x, 6);
        expect(got.y).toBeCloseTo(expected.y, 6);
      }
      expect(ctx.stack).toHaveLength(0);
    });
  }

  it('drawFitted in blur mode draws a blurred, dimmed background first, then the sharp picture', () => {
    const ctx = new AffineCtx();
    const src: SourceGeometry = { width: 1920, height: 1080, rotation: 0 };
    drawFitted(asCtx(ctx), {} as CanvasImageSource, src, planFit(src, { mode: 'blur' }));
    expect(ctx.draws.map((d) => d.filter)).toEqual(['blur(48px)', 'none']);
    expect(ctx.fills).toHaveLength(1);
    expect(ctx.stack).toHaveLength(0);
    expect(FRAME).toEqual({ width: 1080, height: 1920 });
  });
});
