/// <reference types="node" />
// Q22: restaurant-promo-02, event-recap-01, product-closeup-01.
// For each: golden draw-call log at fixed frames, three edge cases (empty
// slots, very long text, a landscape video), safe zone with Amharic and
// English, and the taste rule. Plus the recap's length and selection rules.
//
// Golden files: tests/golden/<id>.json. To accept an intended change, run
//   UPDATE_GOLDEN=1 npx vitest run tests/templates-q22.test.ts
// and review the diff of the golden file in git.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { rectInside, safeRect, type Rect } from '../src/engine/safe-zones';
import type { Measure } from '../src/engine/text/layout';
import { effectiveDurationS } from '../src/templates/duration';
import { mediaSlots, type Manifest } from '../src/templates/manifest';
import { overlaysOverlap, type TasteDeclaration } from '../src/templates/shared/toolkit';
import { MIN_CLIP_S, selectClips, type Candidate } from '../src/templates/selection';
import type { MediaHandle, TemplateInputs, TemplateScene } from '../src/templates/types';
import { emptyInputs } from '../src/templates/types';
import { buildExportSpec } from '../src/export/project-inputs';
import { newProject } from '../src/project/schema';
import { RecordingContext } from './helpers/recording-ctx';
import * as restaurant from '../src/templates/restaurant-promo-02/scene';
import * as recap from '../src/templates/event-recap-01/scene';
import * as product from '../src/templates/product-closeup-01/scene';
import restaurantSample from '../src/templates/restaurant-promo-02/sample/inputs.json';
import recapSample from '../src/templates/event-recap-01/sample/inputs.json';
import productSample from '../src/templates/product-closeup-01/sample/inputs.json';

const HERE = dirname(fileURLToPath(import.meta.url));
const measure: Measure = (text, px) => text.length * px * 0.5;
const SAFE = safeRect('universal');

interface Layouts {
  name: string;
  all: (text: Record<string, string>) => Rect[][];
}

interface TemplateUnderTest {
  id: string;
  manifest: Manifest;
  scene: TemplateScene;
  taste: TasteDeclaration;
  sample: { english: Record<string, string>; amharic: Record<string, string>; long: Record<string, string> };
  layouts: Layouts;
  source: string;
  /** Frames the golden log covers. */
  goldenTimes: number[];
}

const TEMPLATES: TemplateUnderTest[] = [
  {
    id: 'restaurant-promo-02',
    manifest: restaurant.manifest,
    scene: restaurant.scene,
    taste: restaurant.TASTE,
    sample: restaurantSample,
    layouts: {
      name: 'restaurant',
      all: (t) => [restaurant.clipLayout(t, measure), restaurant.endLayout(t, measure, true), restaurant.endLayout(t, measure, false)].map(restaurant.layoutRects),
    },
    source: 'src/templates/restaurant-promo-02/scene.ts',
    goldenTimes: [0, 0.5, 5, 6.5, 12, 16.8, 18, 19.9],
  },
  {
    id: 'event-recap-01',
    manifest: recap.manifest,
    scene: recap.scene,
    taste: recap.TASTE,
    sample: recapSample,
    layouts: {
      name: 'recap',
      all: (t) => [recap.titleLayout(t, measure), recap.clipLayout(t, measure), recap.endLayout(t, measure, true), recap.endLayout(t, measure, false)].map(recap.layoutRects),
    },
    source: 'src/templates/event-recap-01/scene.ts',
    goldenTimes: [0, 1, 2.85, 4, 10, 20, 27.9, 29.5],
  },
  {
    id: 'product-closeup-01',
    manifest: product.manifest,
    scene: product.scene,
    taste: product.TASTE,
    sample: productSample,
    layouts: {
      name: 'product',
      all: (t) => [product.clipLayout(t, measure), product.endLayout(t, measure, true), product.endLayout(t, measure, false)].map(product.layoutRects),
    },
    source: 'src/templates/product-closeup-01/scene.ts',
    goldenTimes: [0, 2, 3.9, 8.5, 11.8, 13, 14.9],
  },
];

// ---- Fakes --------------------------------------------------------------------

interface Drawn {
  key: string;
  t: number;
  src: Rect;
  dst: Rect;
}

function fakeMedia(key: string, log: Drawn[], kind: 'video' | 'image', w: number, h: number, durationS = 4): MediaHandle {
  return {
    kind,
    width: w,
    height: h,
    ...(kind === 'video' ? { durationS } : {}),
    draw(ctx, t, src, dst) {
      log.push({ key, t, src: { ...src }, dst: { ...dst } });
      ctx.fillRect(dst.x, dst.y, dst.width, dst.height);
      ctx.fillText(`media:${key}@${t.toFixed(3)}`, src.x, src.y);
    },
  };
}

/** Every media slot filled (alternating portrait video and photo), the logo, and the given text. */
function fullInputs(m: Manifest, text: Record<string, string>, log: Drawn[] = []): TemplateInputs {
  const inputs = emptyInputs(m);
  mediaSlots(m).forEach((s, i) => {
    inputs.media[s.key] = i % 2 === 0 ? fakeMedia(s.key, log, 'video', 1080, 1920) : fakeMedia(s.key, log, 'image', 1200, 1600);
  });
  inputs.media['logo'] = fakeMedia('logo', log, 'image', 400, 400);
  inputs.text = { ...text };
  return inputs;
}

function render(scene: TemplateScene, inputs: TemplateInputs, t: number): RecordingContext {
  const ctx = new RecordingContext();
  scene.render(ctx, t, inputs);
  return ctx;
}

function durationOf(tpl: TemplateUnderTest, inputs: TemplateInputs): number {
  return effectiveDurationS(tpl.manifest, mediaSlots(tpl.manifest).filter((s) => inputs.media[s.key]).length);
}

const AMHARIC_200 = 'ሰላም ካፌ ትኩስ ቡና '.repeat(20).slice(0, 200);
const ENGLISH_200 = 'Fresh coffee and warm bread every morning '.repeat(6).slice(0, 200);

for (const tpl of TEMPLATES) {
  describe(tpl.id, () => {
    it('golden: the draw-call log at fixed frames matches tests/golden', () => {
      const inputs = fullInputs(tpl.manifest, tpl.sample.english);
      const frames: Record<string, { lines: number; sha256: string }> = {};
      for (const t of tpl.goldenTimes) {
        const log = render(tpl.scene, inputs, t).log.join('\n');
        frames[t.toFixed(2)] = { lines: log.split('\n').length, sha256: createHash('sha256').update(log).digest('hex') };
      }
      const file = join(HERE, 'golden', `${tpl.id}.json`);
      if (process.env['UPDATE_GOLDEN'] === '1' || !existsSync(file)) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(frames, null, 2)}\n`);
      }
      expect(frames).toEqual(JSON.parse(readFileSync(file, 'utf8')));
    });

    it('edge case: all slots empty still draws a full frame at every half second, with no text and no throw', () => {
      const inputs = emptyInputs(tpl.manifest);
      const d = durationOf(tpl, inputs);
      for (let t = 0; t < d; t += 0.5) {
        const ctx = render(tpl.scene, inputs, t);
        expect(ctx.log.some((l) => l.startsWith('fillRect(0, 0, 1080, 1920)'))).toBe(true);
        expect(ctx.log.some((l) => l.startsWith('fillText'))).toBe(false);
      }
    });

    it('edge case: very long text (200 characters, Amharic and English) stays inside the safe zone and renders', () => {
      const textKeys = tpl.manifest.slots.filter((s) => s.type === 'text' && s.pattern !== 'phone').map((s) => s.key);
      for (const long of [AMHARIC_200, ENGLISH_200]) {
        const text: Record<string, string> = { phone: '+251 911 234 567 / +251 922 345 678' };
        for (const k of textKeys) text[k] = long;
        for (const rects of tpl.layouts.all(text)) for (const r of rects) expect(rectInside(r, SAFE)).toBe(true);
        const inputs = fullInputs(tpl.manifest, text);
        for (let t = 0; t < durationOf(tpl, inputs); t += 1) expect(() => render(tpl.scene, inputs, t)).not.toThrow();
      }
    });

    it('edge case: a landscape video is cropped to fill its area (same shape), never stretched', () => {
      const log: Drawn[] = [];
      const first = mediaSlots(tpl.manifest)[0];
      if (!first) throw new Error('no media slot');
      const inputs = emptyInputs(tpl.manifest);
      inputs.media[first.key] = fakeMedia(first.key, log, 'video', 1920, 1080, 10);
      const d = durationOf(tpl, inputs);
      for (let t = 0; t < d; t += 0.25) render(tpl.scene, inputs, t);
      const draws = log.filter((x) => x.key === first.key);
      expect(draws.length).toBeGreaterThan(0);
      for (const x of draws) {
        expect(x.src.width / x.src.height).toBeCloseTo(x.dst.width / x.dst.height, 3);
        expect(x.src.x).toBeGreaterThanOrEqual(0);
        expect(x.src.x + x.src.width).toBeLessThanOrEqual(1920 + 1e-6);
        expect(x.t).toBeLessThan(10);
      }
    });

    for (const [name, key] of [
      ['English', 'english'],
      ['Amharic', 'amharic'],
      ['long sample', 'long'],
    ] as const) {
      it(`keeps every element inside the universal safe zone (${name})`, () => {
        for (const rects of tpl.layouts.all(tpl.sample[key])) {
          expect(rects.length).toBeGreaterThan(0);
          for (const r of rects) expect(rectInside(r, SAFE)).toBe(true);
        }
      });
    }

    it('taste rule: one transition family, at most two text animations, one overlay at a time', () => {
      expect(tpl.taste.transitions).toEqual([tpl.manifest.transition.id]);
      expect(tpl.taste.textAnimations.length).toBeLessThanOrEqual(2);
      for (const d of [tpl.manifest.format.variable?.minDuration ?? tpl.manifest.format.duration, tpl.manifest.format.duration]) {
        expect(overlaysOverlap(tpl.taste.overlays(d))).toBe(false);
        for (const o of tpl.taste.overlays(d)) expect(o.outS).toBeGreaterThan(o.inS);
      }
      // The source only uses the declared text animations, and no hard-coded transition.
      const src = readFileSync(join(HERE, '..', tpl.source), 'utf8');
      const used = new Set([...src.matchAll(/drawBlock\([^;]*?'([a-z-]+)'/g)].map((m) => m[1]));
      for (const anim of used) expect(tpl.taste.textAnimations).toContain(anim);
      expect(src).not.toMatch(/drawTransition\(ctx, '/);
    });

    it('is deterministic and balances save/restore', () => {
      const inputs = fullInputs(tpl.manifest, tpl.sample.amharic);
      const a = render(tpl.scene, inputs, 5).log;
      render(tpl.scene, inputs, 9);
      expect(render(tpl.scene, inputs, 5).log).toEqual(a);
      for (const t of tpl.goldenTimes) {
        const log = render(tpl.scene, inputs, t).log;
        expect(log.filter((l) => l.startsWith('save(')).length).toBe(log.filter((l) => l.startsWith('restore(')).length);
      }
    });

    it('reports clip windows that cover the clip part without gaps', () => {
      const inputs = fullInputs(tpl.manifest, tpl.sample.english);
      const w = tpl.scene.clipWindows?.(inputs) ?? [];
      expect(w.length).toBe(mediaSlots(tpl.manifest).length);
      w.forEach((x, i) => {
        const prev = w[i - 1];
        if (prev) expect(x.startS).toBeCloseTo(prev.endS, 6);
      });
    });
  });
}

describe('event-recap-01 length and clip selection', () => {
  const m = recap.manifest;

  it('lasts 6 s + 2.5 s per clip, between 30 and 45 s', () => {
    expect(effectiveDurationS(m, 0)).toBe(30);
    expect(effectiveDurationS(m, 9)).toBe(30);
    expect(effectiveDurationS(m, 10)).toBe(31);
    expect(effectiveDurationS(m, 14)).toBe(41);
    expect(effectiveDurationS(m, 16)).toBe(45);
    const inputs = fullInputs(m, recapSample.english);
    expect(recap.recapDuration(inputs)).toBe(45);
    const windows = recap.scene.clipWindows?.(inputs) ?? [];
    expect(windows[0]?.startS).toBe(3);
    expect(windows.at(-1)?.endS).toBeCloseTo(42, 6);
  });

  it('the export uses the same length', () => {
    const p = newProject('recap', m.id);
    const files = new Map<string, File>();
    for (let i = 1; i <= 12; i++) {
      p.media.push({ id: `v${i}`, path: `media/v${i}.mp4`, kind: 'video' });
      p.slots[`clip${i}`] = { kind: 'media', mediaId: `v${i}` };
      files.set(`v${i}`, new File([new Uint8Array([1])], `v${i}.mp4`));
    }
    const spec = buildExportSpec(p, m, (id) => files.get(id));
    if (!spec.ok) throw new Error(spec.error);
    expect(spec.spec.durationS).toBe(36);
  });

  it('selects clips: skips unreadable, sound and sub-1 s clips, keeps order, spreads when too many, trims videos to the middle', () => {
    const c = (id: string, kind: Candidate['kind'], d: number | null, usable = true): Candidate => ({ mediaId: id, kind, durationS: d, usable });
    const few = selectClips(m, [c('a', 'video', 10), c('b', 'video', 0.6), c('c', 'audio', 30), c('d', 'image', null), c('e', 'video', 3, false), c('f', 'video', 2)]);
    expect(few.picks.map((p) => p.mediaId)).toEqual(['a', 'd', 'f']);
    expect(few.skipped).toEqual([
      { mediaId: 'b', reason: `shorter than ${MIN_CLIP_S} s` },
      { mediaId: 'c', reason: 'sound file' },
      { mediaId: 'e', reason: 'cannot be read' },
    ]);
    // 3 clips → 30 s video → (30 - 6) / 3 = 8 s each: a 10 s clip uses 1..9 s; a 2 s clip is used whole.
    expect(few.picks[0]).toEqual({ mediaId: 'a', trimStartS: 1, trimEndS: 9 });
    expect(few.picks[2]).toEqual({ mediaId: 'f' });

    const many = selectClips(
      m,
      Array.from({ length: 40 }, (_, i) => c(`v${i}`, 'video', 6)),
    );
    expect(many.picks).toHaveLength(16);
    expect(many.picks[0]?.mediaId).toBe('v0');
    expect(many.picks.at(-1)?.mediaId).toBe('v37');
    expect(many.skipped).toHaveLength(24);
    // 16 clips → 45 s → (45 - 6) / 16 = 2.4375 s from the middle of each 6 s clip.
    expect(many.picks[0]).toEqual({ mediaId: 'v0', trimStartS: 1.781, trimEndS: 4.219 });
  });

  it('fixed-length templates keep each clip whole', () => {
    const r = selectClips(restaurant.manifest, [{ mediaId: 'a', kind: 'video', durationS: 20, usable: true }]);
    expect(r.picks).toEqual([{ mediaId: 'a' }]);
  });
});
