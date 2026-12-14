import { describe, expect, it } from 'vitest';
import { CAPTION_STYLE_LIST, drawCaptions, emptyTrack, layoutCaption } from '../src/captions';
import {
  coveredRects,
  DEFAULT_SAFE_ZONE,
  rectIsSafe,
  rectsOverlap,
  SAFE_ZONE_PRESETS,
  safeRect,
} from '../src/engine/safe-zones';
import type { Measure } from '../src/engine/text/layout';
import { clipLayout, endCardLayout, layoutRects, SAFE, type CafeFitSpecs } from '../src/templates/cafe-promo-01/layout';
import { manifest } from '../src/templates/cafe-promo-01/scene';
import sample from '../src/templates/cafe-promo-01/sample/inputs.json';
import { findTextSlot } from '../src/templates/manifest';
import { RecordingContext } from './helpers/recording-ctx';

const measure: Measure = (text, px) => text.length * px * 0.5;

describe('safe-zone presets (Q10)', () => {
  it('hold the recorded numbers', () => {
    expect(SAFE_ZONE_PRESETS.universal.margins).toEqual({ top: 288, bottom: 672, left: 120, right: 192 });
    expect(SAFE_ZONE_PRESETS.tiktok.margins).toEqual({ top: 240, bottom: 660, left: 120, right: 120 });
    expect(SAFE_ZONE_PRESETS.tiktok.blocked).toEqual([{ x: 900, y: 840, width: 180, height: 1080 }]);
    expect(SAFE_ZONE_PRESETS.reels.margins).toEqual({ top: 270, bottom: 670, left: 65, right: 120 });
    expect(SAFE_ZONE_PRESETS.shorts.margins).toEqual({ top: 288, bottom: 672, left: 48, right: 192 });
    expect(SAFE_ZONE_PRESETS.messaging.margins).toEqual({ top: 60, bottom: 60, left: 60, right: 60 });
  });

  it('default to universal (768 x 960 at x 120, y 288)', () => {
    expect(DEFAULT_SAFE_ZONE).toBe('universal');
    expect(safeRect()).toEqual({ x: 120, y: 288, width: 768, height: 960 });
    expect(SAFE).toEqual(safeRect('universal'));
  });

  it('the TikTok rail blocks a box that is inside the TikTok margins', () => {
    const box = { x: 800, y: 1000, width: 150, height: 100 };
    expect(rectIsSafe(box, 'reels')).toBe(true);
    expect(rectIsSafe(box, 'tiktok')).toBe(false);
    expect(coveredRects('tiktok').some((r) => rectsOverlap(r, box))).toBe(true);
  });
});

describe('cafe-promo-01 and captions stay inside the universal zone (Q10)', () => {
  const specs: CafeFitSpecs = {
    headline: findTextSlot(manifest, 'headline')?.fit ?? fail(),
    price: findTextSlot(manifest, 'price')?.fit ?? fail(),
    phone: findTextSlot(manifest, 'phone')?.fit ?? fail(),
  };
  const veryLong = 'Selam Cafe ሰላም ካፌ '.repeat(20);
  const cases: Array<[string, Record<string, string>]> = [
    ['English', sample.english],
    ['Amharic', sample.amharic],
    ['very long headline', { ...sample.long, headline: veryLong }],
  ];

  for (const [name, text] of cases) {
    it(`cafe text boxes (${name})`, () => {
      for (const layout of [clipLayout(text, specs, measure), endCardLayout(text, specs, measure, true), endCardLayout(text, specs, measure, false)]) {
        for (const r of layoutRects(layout)) expect(rectIsSafe(r, 'universal')).toBe(true);
      }
    });

    it(`caption area for every style (${name})`, () => {
      for (const style of CAPTION_STYLE_LIST) {
        const layout = layoutCaption(text.headline ?? '', style, measure);
        expect(layout).not.toBeNull();
        if (layout) expect(rectIsSafe(layout.rect, 'universal')).toBe(true);
      }
    });
  }

  it('captions drawn with the real draw function also stay inside', () => {
    const track = { ...emptyTrack('am'), cues: [{ id: 'c1', start: 0, end: 2, text: veryLong }] };
    for (const style of CAPTION_STYLE_LIST) {
      const layout = drawCaptions(new RecordingContext(), track, 1, 'x', style.id);
      expect(layout && rectIsSafe(layout.rect, 'universal')).toBe(true);
    }
  });
});

function fail(): never {
  throw new Error('missing slot');
}
