import { describe, expect, it } from 'vitest';
import { buildShowcaseProject, chooseShowcaseTemplate, nameSlotKey, phoneSlotKey, photoSlotKeys, showcaseCameraMove, showcaseEligible, type ShowcaseRequest } from '../src/showcase/showcase';
import { parseManifest, type Manifest } from '../src/templates/manifest';
import { projectSchema } from '../src/project/schema';
import { buildExportSpec } from '../src/export/project-inputs';
import { watermarkPositions, WATERMARK, drawWatermark } from '../src/engine/watermark';
import { scene as cafeScene } from '../src/templates/cafe-promo-01/scene';
import type { MediaHandle, TemplateInputs } from '../src/templates/types';
import type { Rect } from '../src/engine/safe-zones';
import { NullContext } from '../src/engine/null-context';
import cafe from '../src/templates/cafe-promo-01/manifest.json';

function m(over: Record<string, unknown> = {}): Manifest {
  const r = parseManifest({ ...cafe, ...over });
  if (!r.ok) throw new Error(r.error);
  return r.manifest;
}

const CAFE = m();
const CLINIC = m({ id: 'clinic-01', name: 'Clinic promo', tags: ['clinic'], format: { ...cafe.format, duration: 20 } });
const LONG_REST = m({ id: 'restaurant-02', name: 'Restaurant long', tags: ['restaurant'], format: { ...cafe.format, duration: 45 } });
const SHOWCASE_REST = m({ id: 'restaurant-03', name: 'Restaurant showcase', tags: ['restaurant', 'showcase'], format: { ...cafe.format, duration: 45 } });
const NO_PHONE = m({ id: 'no-phone', tags: ['clinic'], slots: cafe.slots.filter((s) => s.key !== 'phone'), format: { ...cafe.format, duration: 10 } });

const REQ: ShowcaseRequest = {
  businessName: 'ሰላም ካፌ',
  phone: '0911 23 45 67',
  tag: 'restaurant',
  logo: { id: 'showcase-logo', name: 'logo-logo.png' },
  photos: [
    { id: 'p1', name: '1-a.png' },
    { id: 'p2', name: '2-b.png' },
    { id: 'p3', name: '3-c.png' },
  ],
};

describe('showcase template matching', () => {
  it('knows which slots a template offers', () => {
    expect(nameSlotKey(CAFE)).toBe('headline');
    expect(phoneSlotKey(CAFE)).toBe('phone');
    expect(photoSlotKeys(CAFE)).toEqual(['clip1', 'clip2', 'clip3', 'clip4']);
    expect(showcaseEligible(CAFE)).toBe(true);
    expect(showcaseEligible(NO_PHONE)).toBe(false);
  });

  it('prefers the asked tag, then a "showcase" tag, then the shortest, then the id', () => {
    expect(chooseShowcaseTemplate([CLINIC, CAFE, LONG_REST], 'restaurant')?.manifest.id).toBe('cafe-promo-01');
    expect(chooseShowcaseTemplate([CLINIC, CAFE, LONG_REST, SHOWCASE_REST], 'restaurant')?.manifest.id).toBe('restaurant-03');
    expect(chooseShowcaseTemplate([CLINIC, CAFE], 'CLINIC')?.manifest.id).toBe('clinic-01');
    expect(chooseShowcaseTemplate([CAFE, m({ id: 'aaa', tags: ['restaurant'] })], 'restaurant')?.manifest.id).toBe('aaa');
  });

  it('falls back to the best eligible template and says why', () => {
    const r = chooseShowcaseTemplate([CAFE, LONG_REST, NO_PHONE], 'school');
    expect(r?.manifest.id).toBe('cafe-promo-01');
    expect(r?.reason).toContain('No template is tagged "school"');
    expect(chooseShowcaseTemplate([CAFE], '')?.reason).toContain('No use case was given');
    expect(chooseShowcaseTemplate([NO_PHONE], 'clinic')).toBeNull();
  });
});

describe('showcase draft project', () => {
  it('fills name, phone, three photos with camera moves, logo, and turns the watermark on', () => {
    const r = buildShowcaseProject(CAFE, REQ);
    if (!r.ok) throw new Error(r.error);
    const p = r.project;
    expect(projectSchema.parse(p)).toEqual(p);
    expect(p.watermark).toBe(true);
    expect(p.name).toBe('ሰላም ካፌ showcase');
    expect(p.slots['headline']).toEqual({ kind: 'text', value: 'ሰላም ካፌ' });
    expect(p.slots['phone']).toEqual({ kind: 'text', value: '0911 23 45 67' });
    expect(p.slots['clip1']).toEqual({ kind: 'media', mediaId: 'p1', camera: 'zoom-in' });
    expect(p.slots['clip2']).toEqual({ kind: 'media', mediaId: 'p2', camera: 'pan-right' });
    expect(p.slots['clip3']).toEqual({ kind: 'media', mediaId: 'p3', camera: 'zoom-out' });
    expect(p.slots['clip4']).toBeUndefined();
    expect(p.slots['logo']).toEqual({ kind: 'media', mediaId: 'showcase-logo' });
    expect(p.media.map((x) => x.id)).toEqual(['p1', 'p2', 'p3', 'showcase-logo']);
    expect(r.notes).toEqual([]);
  });

  it('works with a missing logo and only one photo', () => {
    const r = buildShowcaseProject(CAFE, { ...REQ, logo: null, photos: [{ id: 'p1', name: '1-a.png' }] });
    if (!r.ok) throw new Error(r.error);
    expect(r.project.slots['logo']).toBeUndefined();
    expect(Object.keys(r.project.slots).sort()).toEqual(['clip1', 'headline', 'phone']);
    expect(r.notes.join(' ')).toContain('No logo');
    expect(projectSchema.parse(r.project)).toEqual(r.project);
  });

  it('works with no photos at all and uses only the first three', () => {
    const none = buildShowcaseProject(CAFE, { ...REQ, photos: [] });
    expect(none.ok && none.notes.join(' ')).toContain('No photos');
    const many = buildShowcaseProject(CAFE, { ...REQ, photos: [1, 2, 3, 4, 5].map((i) => ({ id: `p${i}`, name: `${i}.png` })) });
    if (!many.ok) throw new Error(many.error);
    expect(many.project.media.filter((x) => x.id.startsWith('p'))).toHaveLength(3);
    expect(many.notes.join(' ')).toContain('first 3');
  });

  it('refuses an empty name or phone, and a template without the needed slots', () => {
    expect(buildShowcaseProject(CAFE, { ...REQ, businessName: '  ' })).toEqual({ ok: false, error: 'Enter the business name.' });
    expect(buildShowcaseProject(CAFE, { ...REQ, phone: '' })).toEqual({ ok: false, error: 'Enter the phone number.' });
    expect(buildShowcaseProject(NO_PHONE, REQ).ok).toBe(false);
  });

  it('keeps a 200-character name as is (the template fits it) and sets a brand colour when given', () => {
    const long = 'ሰላም ካፌ '.repeat(30).slice(0, 200);
    const r = buildShowcaseProject(CAFE, { ...REQ, businessName: long, primary: '#16A085' });
    if (!r.ok) throw new Error(r.error);
    expect(r.project.slots['headline']).toEqual({ kind: 'text', value: long.trim() });
    expect(r.project.brand).toEqual({ name: long.trim(), primary: '#16a085', font: 'Noto Sans Ethiopic', phone: '0911 23 45 67', logoMediaId: 'showcase-logo' });
  });

  it('the export spec carries the camera moves and the watermark; turning it off removes it', () => {
    const r = buildShowcaseProject(CAFE, REQ);
    if (!r.ok) throw new Error(r.error);
    const file = new File([new Uint8Array([1])], 'x.png', { type: 'image/png' });
    const spec = buildExportSpec(r.project, CAFE, () => file);
    if (!spec.ok) throw new Error(spec.error);
    expect(spec.spec.watermark).toBe(true);
    expect(spec.spec.camera).toEqual({ clip1: 'zoom-in', clip2: 'pan-right', clip3: 'zoom-out' });
    const off = { ...r.project };
    delete off.watermark;
    const spec2 = buildExportSpec(off, CAFE, () => file);
    expect(spec2.ok && spec2.spec.watermark).toBeUndefined();
  });

  it('cycles camera moves', () => {
    expect([0, 1, 2, 3, 4].map(showcaseCameraMove)).toEqual(['zoom-in', 'pan-right', 'zoom-out', 'pan-left', 'zoom-in']);
  });
});

describe('Ken Burns in the cafe template', () => {
  function photo(log: Rect[]): MediaHandle {
    return { kind: 'image', width: 1200, height: 900, draw: (_ctx, _t, src) => void log.push({ ...src }) };
  }
  function inputs(camera?: TemplateInputs['camera'], log: Rect[] = []): TemplateInputs {
    return { media: { clip1: photo(log) }, text: {}, focus: {}, theme: CAFE.theme, transition: CAFE.transition, ...(camera ? { camera } : {}) };
  }

  it('uses the camera move from the motion library when one is set', () => {
    const at = (camera: TemplateInputs['camera'], t: number) => {
      const log: Rect[] = [];
      cafeScene.render(new NullContext(), t, inputs(camera, log));
      return log[0];
    };
    const start = at({ clip1: 'pan-right' }, 0.1);
    const end = at({ clip1: 'pan-right' }, 25);
    expect(start && end).toBeTruthy();
    // Pan right: the crop moves right, same size.
    expect((end?.x ?? 0) > (start?.x ?? 0)).toBe(true);
    expect(end?.width).toBeCloseTo(start?.width ?? 0, 5);
    const zin0 = at({ clip1: 'zoom-in' }, 0.1);
    const zin1 = at({ clip1: 'zoom-in' }, 25);
    expect((zin1?.width ?? 0) < (zin0?.width ?? 0)).toBe(true);
  });

  it('keeps its own push-in when no move is set (golden unchanged)', () => {
    const log: Rect[] = [];
    cafeScene.render(new NullContext(), 0.1, inputs(undefined, log));
    const withMove: Rect[] = [];
    cafeScene.render(new NullContext(), 0.1, inputs({ clip1: 'pan-left' }, withMove));
    expect(log[0]).not.toEqual(withMove[0]);
  });
});

describe('watermark', () => {
  it('covers the whole frame and draws a label', () => {
    const pos = watermarkPositions();
    expect(pos.length).toBeGreaterThan(10);
    // Every point of the frame, seen in the rotated pattern's coordinates, has a word within one step.
    const a = Math.PI / 6;
    for (const [fx, fy] of [[0, 0], [1080, 0], [0, 1920], [1080, 1920], [540, 960], [100, 1500]] as const) {
      const dx = fx - 540;
      const dy = fy - 960;
      const rx = dx * Math.cos(a) - dy * Math.sin(a);
      const ry = dx * Math.sin(a) + dy * Math.cos(a);
      const nearest = Math.min(...pos.map((p) => Math.hypot(p.x - rx, p.y - ry)));
      expect(nearest).toBeLessThan(420);
    }
    const ctx = new NullContext();
    expect(() => drawWatermark(ctx)).not.toThrow();
    expect(WATERMARK.word).toBe('SAMPLE');
  });
});
