import { describe, expect, it } from 'vitest';
import { createRunner } from '../src/engine/scene';
import { rectInside, safeRect } from '../src/engine/safe-zones';
import { fitText, type TextFitSpec } from '../src/engine/text/fit';
import { ELLIPSIS, wrapUnits, type Measure } from '../src/engine/text/layout';
import { endCardLayout, clipLayout, layoutRects, type CafeFitSpecs } from '../src/templates/cafe-promo-01/layout';
import { CLIPS_END, manifest, scene, TIMES } from '../src/templates/cafe-promo-01/scene';
import sample from '../src/templates/cafe-promo-01/sample/inputs.json';
import { humanizeKey, manifestToFormFields } from '../src/templates/form';
import { findTextSlot, parseManifest } from '../src/templates/manifest';
import { buildRegistry, folderOf, loadRegistry } from '../src/templates/registry';
import { emptyInputs, exampleInputs, type MediaHandle, type TemplateInputs } from '../src/templates/types';
import { RecordingContext } from './helpers/recording-ctx';

/** Same rule as the recording context: half the font size per UTF-16 unit. */
const measure: Measure = (text, px) => text.length * px * 0.5;

const SPECS: CafeFitSpecs = {
  headline: spec('headline'),
  price: spec('price'),
  phone: spec('phone'),
};
function spec(key: string): TextFitSpec {
  const slot = findTextSlot(manifest, key);
  if (!slot) throw new Error(`no slot ${key}`);
  return slot.fit;
}

function cloneManifestJson(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(manifest));
}

describe('manifest schema', () => {
  it('accepts the cafe-promo-01 manifest and fills defaults', () => {
    expect(manifest.id).toBe('cafe-promo-01');
    expect(manifest.slots.filter((s) => s.type === 'media')).toHaveLength(4);
    const headline = findTextSlot(manifest, 'headline');
    expect(headline?.fit.wordSplit).toBe(false);
    expect(headline?.lang).toEqual(['am', 'en']);
  });

  it('rejects duplicate slot keys, bad colours, a text slot without a box, and bad fps', () => {
    const dup = cloneManifestJson();
    dup['slots'] = [...manifest.slots, manifest.slots[0]];
    const r1 = parseManifest(dup);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toContain('duplicate slot key "clip1"');

    const colour = cloneManifestJson();
    colour['theme'] = { primary: 'red', font: 'x' };
    expect(parseManifest(colour).ok).toBe(false);

    const noFit = cloneManifestJson();
    noFit['slots'] = [{ key: 'headline', type: 'text', maxChars: 28 }];
    expect(parseManifest(noFit).ok).toBe(false);

    const fps = cloneManifestJson();
    fps['format'] = { width: 1080, height: 1920, fps: 25, duration: 30 };
    expect(parseManifest(fps).ok).toBe(false);

    const badRange = cloneManifestJson();
    badRange['slots'] = [{ key: 'h', type: 'text', fit: { width: 800, maxLines: 2, maxPx: 40, minPx: 60 } }];
    const r2 = parseManifest(badRange);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('minPx must not be larger than maxPx');
  });

  it('rejects unknown keys so typos are caught', () => {
    const typo = cloneManifestJson();
    typo['captionz'] = {};
    expect(parseManifest(typo).ok).toBe(false);
  });
});

describe('registry', () => {
  it('loads cafe-promo-01 from src/templates with no errors', () => {
    const registry = loadRegistry();
    expect(registry.errors).toEqual([]);
    expect(registry.templates.get('cafe-promo-01')?.scene.id).toBe('cafe-promo-01');
  });

  it('reports broken templates without dropping good ones', () => {
    const good = { scene };
    const registry = buildRegistry(
      {
        './cafe-promo-01/manifest.json': manifest,
        './other/manifest.json': { ...manifest, id: 'not-other' },
        './broken/manifest.json': { id: 'broken' },
        './no-scene/manifest.json': { ...manifest, id: 'no-scene' },
      },
      { './cafe-promo-01/scene.ts': good, './other/scene.ts': good, './broken/scene.ts': good, './orphan/scene.ts': good },
    );
    expect([...registry.templates.keys()]).toEqual(['cafe-promo-01']);
    expect(registry.errors.some((e) => e.startsWith('other: manifest id "not-other"'))).toBe(true);
    expect(registry.errors.some((e) => e.startsWith('broken: invalid manifest.json'))).toBe(true);
    expect(registry.errors.some((e) => e.startsWith('no-scene: scene.ts must export'))).toBe(true);
    expect(registry.errors.some((e) => e.startsWith('orphan: scene.ts has no manifest.json'))).toBe(true);
  });

  it('finds the folder on Windows and POSIX paths', () => {
    expect(folderOf('./cafe-promo-01/manifest.json')).toBe('cafe-promo-01');
    expect(folderOf('src\\templates\\cafe-promo-01\\scene.ts')).toBe('cafe-promo-01');
    expect(folderOf('./x/readme.md')).toBeNull();
  });
});

describe('form fields', () => {
  it('builds one field per slot from the manifest', () => {
    const fields = manifestToFormFields(manifest);
    expect(fields.map((f) => `${f.kind}:${f.key}:${f.label}`)).toEqual([
      'media:clip1:Clip 1',
      'media:clip2:Clip 2',
      'media:clip3:Clip 3',
      'media:clip4:Clip 4',
      'text:headline:Headline',
      'text:price:Price',
      'image:logo:Logo',
      'text:phone:Phone',
    ]);
    const phone = fields.find((f) => f.key === 'phone');
    expect(phone?.kind === 'text' && phone.inputMode).toBe('tel');
    const headline = fields.find((f) => f.key === 'headline');
    expect(headline?.kind === 'text' && headline.multiline).toBe(true);
    const clip = fields.find((f) => f.key === 'clip1');
    expect(clip?.kind === 'media' && clip.accept).toBe('video/*,image/*');
  });

  it('humanizes keys', () => {
    expect(humanizeKey('phoneNumber')).toBe('Phone number');
    expect(humanizeKey('clip12')).toBe('Clip 12');
  });
});

describe('text fitting', () => {
  const headline = SPECS.headline;

  it('shrinks a long headline, keeps whole words, and ends with …', () => {
    const fit = fitText(sample.long.headline, headline, measure);
    expect(fit.lines.length).toBeLessThanOrEqual(2);
    expect(fit.truncated).toBe(true);
    expect(fit.fontPx).toBe(headline.minPx);
    expect(fit.lines.at(-1)?.endsWith(ELLIPSIS)).toBe(true);
    for (const line of fit.lines) expect(measure(line, fit.fontPx)).toBeLessThanOrEqual(headline.width);
    // Every word shown is a whole word of the input.
    const words = new Set(sample.long.headline.split(' '));
    for (const w of fit.lines.join(' ').replace(ELLIPSIS, '').split(' ').filter(Boolean)) expect(words.has(w)).toBe(true);
  });

  it('never splits an Amharic word in a headline', () => {
    const text = 'እንኳንደህናመጣችሁወደሰላምካፌበጣምእናመሰግናለን ቡና';
    const fit = fitText(text, headline, measure);
    expect(fit.brokenWords).toEqual([]);
    const units = wrapUnits(text).units.map((u) => u.trim());
    for (const line of fit.lines) {
      for (const piece of line.replace(ELLIPSIS, '').split(' ').filter(Boolean)) expect(units).toContain(piece);
    }
    for (const line of fit.lines) expect(measure(line, fit.fontPx)).toBeLessThanOrEqual(headline.width);
  });

  it('keeps Ethiopic punctuation with its word', () => {
    const fit = fitText(sample.amharic.headline, { ...headline, width: 300 }, measure);
    for (const line of fit.lines) expect(line.startsWith('፤')).toBe(false);
  });

  it('shrinks a long phone number instead of cutting digits', () => {
    // 53 characters: 1060 px at minPx 40 in the test measure, so it must go below minPx.
    const phone = '+251 911 234 567 / +251 922 345 678 / +251 933 456 789';
    const fit = fitText(phone, SPECS.phone, measure);
    expect(fit.truncated).toBe(false);
    expect(fit.lines).toEqual([phone]);
    expect(fit.fontPx).toBeLessThan(SPECS.phone.minPx);
    expect(measure(fit.lines[0] ?? '', fit.fontPx)).toBeLessThanOrEqual(SPECS.phone.width);
  });

  it('returns nothing for empty or blank text', () => {
    expect(fitText('   ', headline, measure).lines).toEqual([]);
  });
});

describe('cafe-promo-01 layout', () => {
  const safe = safeRect('universal');
  const cases: Array<[string, Record<string, string>]> = [
    ['english', sample.english],
    ['amharic', sample.amharic],
    ['long', sample.long],
    ['200 characters', { headline: 'ቡና '.repeat(67), price: '9'.repeat(30), phone: '0'.repeat(40) }],
  ];
  for (const [name, text] of cases) {
    it(`keeps every element inside the safe zone (${name})`, () => {
      for (const layout of [clipLayout(text, SPECS, measure), endCardLayout(text, SPECS, measure, true), endCardLayout(text, SPECS, measure, false)]) {
        const rects = layoutRects(layout);
        expect(rects.length).toBeGreaterThan(0);
        for (const r of rects) expect(rectInside(r, safe)).toBe(true);
      }
    });
  }

  it('end card elements do not overlap', () => {
    const layout = endCardLayout(sample.long, SPECS, measure, true);
    const rects = layoutRects(layout);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        if (!a || !b) continue;
        const overlap = a.y < b.y + b.height && b.y < a.y + a.height && a.x < b.x + b.width && b.x < a.x + a.width;
        expect(overlap).toBe(false);
      }
    }
  });
});

// ---- Scene -------------------------------------------------------------------

interface DrawCall {
  key: string;
  t: number;
}

function fakeMedia(key: string, calls: DrawCall[], kind: 'video' | 'image' = 'video', w = 1920, h = 1080): MediaHandle {
  return {
    kind,
    width: w,
    height: h,
    durationS: kind === 'video' ? 5 : undefined,
    draw(ctx, t, src, dst) {
      calls.push({ key, t });
      ctx.fillRect(dst.x, dst.y, dst.width, dst.height);
      ctx.fillText(`media:${key}`, src.x, src.y);
    },
  };
}

function render(inputs: TemplateInputs, t: number): RecordingContext {
  const ctx = new RecordingContext();
  scene.render(ctx, t, inputs);
  return ctx;
}

const SAMPLE_TIMES = Array.from({ length: 61 }, (_, i) => i * 0.5); // 0..30 s

describe('cafe-promo-01 scene', () => {
  it('renders every half second with all slots empty: no text, no media, no throw', () => {
    const inputs = emptyInputs(manifest);
    for (const t of SAMPLE_TIMES) {
      const ctx = render(inputs, t);
      expect(ctx.log.some((l) => l.startsWith('fillText') || l.startsWith('drawImage'))).toBe(false);
      expect(ctx.log.some((l) => l.startsWith('fillRect(0, 0, 1080, 1920)'))).toBe(true);
    }
  });

  it('draws example text when only text slots are filled', () => {
    const inputs = exampleInputs(manifest);
    expect(render(inputs, 5).log.some((l) => l.includes('fillText("Selam Cafe"'))).toBe(true);
    expect(render(inputs, 12).log.some((l) => l.includes('fillText("120 birr"'))).toBe(true);
    expect(render(inputs, 20).log.some((l) => l.includes('fillText("0911 23 45 67"'))).toBe(true);
    expect(render(inputs, 29).log.some((l) => l.includes('fillText("Selam Cafe"'))).toBe(true);
  });

  it('skips empty clip slots and shares the time between the others', () => {
    const calls: DrawCall[] = [];
    const inputs = exampleInputs(manifest);
    inputs.media['clip1'] = fakeMedia('clip1', calls);
    inputs.media['clip3'] = fakeMedia('clip3', calls, 'image', 1080, 1920);
    for (const t of SAMPLE_TIMES) render(inputs, t);
    const keys = new Set(calls.map((c) => c.key));
    expect(keys).toEqual(new Set(['clip1', 'clip3']));
    // clip1 owns 0–13 s, clip3 13–26 s.
    calls.length = 0;
    render(inputs, 10);
    expect(calls.map((c) => c.key)).toEqual(['clip1']);
    calls.length = 0;
    render(inputs, 20);
    expect(calls.map((c) => c.key)).toEqual(['clip3']);
  });

  it('never asks a video for a time past its end', () => {
    const calls: DrawCall[] = [];
    const inputs = exampleInputs(manifest);
    inputs.media['clip1'] = fakeMedia('clip1', calls); // 5 s video in a 26 s slot
    for (let t = 0; t < 30; t += 1 / 30) render(inputs, t);
    for (const c of calls) expect(c.t).toBeLessThan(5);
  });

  it('keeps clip time continuous through a transition', () => {
    const calls: DrawCall[] = [];
    const inputs = exampleInputs(manifest);
    inputs.media['clip1'] = fakeMedia('clip1', calls, 'video');
    inputs.media['clip2'] = fakeMedia('clip2', calls, 'video');
    for (let i = 360; i < 420; i++) render(inputs, i / 30); // around the 13 s cut
    const clip2 = calls.filter((c) => c.key === 'clip2').map((c) => c.t);
    // The transition starts at 12.6 s (frame 378). At p = 0 clip2 is fully off-screen and not
    // drawn, so its first draw is frame 379, which is local time 1/30 s.
    expect(clip2[0]).toBeCloseTo(1 / 30, 5);
    for (let i = 1; i < clip2.length; i++) expect((clip2[i] ?? 0) - (clip2[i - 1] ?? 0)).toBeCloseTo(1 / 30, 5);
  });

  it('end card without a logo draws no logo but keeps the headline', () => {
    const inputs = exampleInputs(manifest);
    const ctx = render(inputs, 29);
    expect(ctx.log.some((l) => l.includes('media:logo'))).toBe(false);
    expect(ctx.log.some((l) => l.includes('fillText("Selam Cafe"'))).toBe(true);
  });

  it('end card with a logo draws it', () => {
    const calls: DrawCall[] = [];
    const inputs = exampleInputs(manifest);
    inputs.media['logo'] = fakeMedia('logo', calls, 'image', 500, 200);
    render(inputs, 29);
    expect(calls.map((c) => c.key)).toEqual(['logo']);
  });

  it('long and Amharic text render without throwing at every overlay time', () => {
    for (const text of [sample.long, sample.amharic]) {
      const inputs = exampleInputs(manifest);
      inputs.text = { ...text };
      for (const t of [TIMES.headlineIn + 1, TIMES.priceIn + 1, TIMES.phoneIn + 1, CLIPS_END + 2]) {
        expect(render(inputs, t).log.some((l) => l.startsWith('fillText'))).toBe(true);
      }
    }
  });

  it('is deterministic: frame 45 is the same before and after frame 90', () => {
    const calls: DrawCall[] = [];
    const inputs = exampleInputs(manifest);
    inputs.media['clip1'] = fakeMedia('clip1', calls);
    const runner = createRunner(scene, inputs, { fps: 30, durationS: manifest.format.duration });
    const a = new RecordingContext();
    runner.draw(a, 45);
    runner.draw(new RecordingContext(), 90);
    const b = new RecordingContext();
    runner.draw(b, 45);
    expect(b.log).toEqual(a.log);
  });

  it('balances save and restore in every frame', () => {
    const inputs = exampleInputs(manifest);
    for (const t of SAMPLE_TIMES) {
      const log = render(inputs, t).log;
      expect(log.filter((l) => l.startsWith('save(')).length).toBe(log.filter((l) => l.startsWith('restore(')).length);
    }
  });
});
