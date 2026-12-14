import { describe, expect, it } from 'vitest';
import { BRAND_LOGO_MEDIA_ID, BrandKitLibrary, DEFAULT_DRAFT, brandKitFileSchema, draftToKit, kitIdFor, kitOfProject, kitToDraft, logoFileName, MemoryKitStore, projectFromKit, validateDraft, type KitDraft } from '../src/brand/kit';
import { filterTemplates, matchesUseCase, previewInputs, previewTime, useCaseCounts, PREVIEW_LENGTH_S } from '../src/app/gallery/gallery-model';
import { parseManifest, type Manifest } from '../src/templates/manifest';
import { projectSchema } from '../src/project/schema';
import { buildExportSpec } from '../src/export/project-inputs';
import cafe from '../src/templates/cafe-promo-01/manifest.json';

function manifest(): Manifest {
  const r = parseManifest(cafe);
  if (!r.ok) throw new Error(r.error);
  return r.manifest;
}

const NOW = new Date('2026-12-15T09:00:00Z');
const AM_DRAFT: KitDraft = { clientName: 'ሰላም ካፌ', primary: '#8E44AD', secondary: '#F1C40F', font: 'Noto Sans Ethiopic', phone: '0911 23 45 67', address: 'ቦሌ፣ አዲስ አበባ' };

describe('brand kit model', () => {
  it('validates a draft field by field', () => {
    expect(validateDraft(AM_DRAFT)).toEqual({});
    const bad = validateDraft({ clientName: '  ', primary: 'red', secondary: '#12345', font: 'Comic Sans', phone: 'call me', address: 'x'.repeat(121) });
    expect(Object.keys(bad).sort()).toEqual(['address', 'clientName', 'font', 'phone', 'primary', 'secondary']);
    expect(validateDraft({ ...DEFAULT_DRAFT, clientName: 'A' })).toEqual({});
    expect(validateDraft({ ...AM_DRAFT, clientName: 'C'.repeat(200) }).clientName).toBeDefined();
  });

  it('makes stable unique ids, including for Amharic names', () => {
    expect(kitIdFor('Selam Café & Bakery', new Set())).toBe('selam-cafe-bakery');
    expect(kitIdFor('Selam Café & Bakery', new Set(['selam-cafe-bakery', 'selam-cafe-bakery-2']))).toBe('selam-cafe-bakery-3');
    expect(kitIdFor('ሰላም ካፌ', new Set())).toBe('kit');
    expect(kitIdFor('ሰላም ካፌ', new Set(['kit']))).toBe('kit-2');
  });

  it('names the logo file from the name or the type', () => {
    expect(logoFileName('Logo.PNG', 'image/png')).toBe('logo.png');
    expect(logoFileName('logo', 'image/svg+xml')).toBe('logo.svg');
    expect(logoFileName('logo.gif', 'image/gif')).toBe('logo.png');
  });

  it('turns a draft into a stored kit and back; blanks are dropped; colours lower-case', () => {
    const kit = draftToKit({ ...AM_DRAFT, address: '  ' }, 'kit', NOW);
    expect(brandKitFileSchema.parse(kit)).toEqual(kit);
    expect(kit.primary).toBe('#8e44ad');
    expect(kit.address).toBeUndefined();
    expect(kitToDraft(kit)).toEqual({ ...AM_DRAFT, primary: '#8e44ad', secondary: '#f1c40f', address: '' });
    expect(() => draftToKit({ ...AM_DRAFT, clientName: '' }, 'kit', NOW)).toThrow('client name');
  });
});

describe('brand kit library', () => {
  it('saves, lists, updates, replaces and removes the logo, and deletes kits', async () => {
    const store = new MemoryKitStore();
    let clock = NOW.getTime();
    const lib = new BrandKitLibrary(store, () => new Date((clock += 1000)));
    const logo = new File([new Uint8Array([137, 80, 78, 71])], 'selam logo.png', { type: 'image/png' });
    const a = await lib.save(AM_DRAFT, { logo });
    const b = await lib.save({ ...DEFAULT_DRAFT, clientName: 'Abebe Clinic' });
    expect(a.id).toBe('kit');
    expect(b.id).toBe('abebe-clinic');
    expect(a.logo).toEqual({ file: 'logo.png', originalName: 'selam logo.png', type: 'image/png' });
    expect((await lib.list()).kits.map((k) => k.clientName)).toEqual(['Abebe Clinic', 'ሰላም ካፌ']);

    const back = await lib.logoFile(a);
    expect(back?.name).toBe('selam logo.png');
    expect(new Uint8Array(await (back ?? new Blob()).arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));

    const updated = await lib.save({ ...AM_DRAFT, phone: '0922 00 00 00' }, { id: a.id });
    expect(updated.createdAt).toBe(a.createdAt);
    expect(updated.updatedAt).not.toBe(a.updatedAt);
    expect(updated.logo).toEqual(a.logo);

    const svg = await lib.save(AM_DRAFT, { id: a.id, logo: new File(['<svg/>'], 'new.svg', { type: 'image/svg+xml' }) });
    expect(svg.logo?.file).toBe('logo.svg');
    expect(await store.exists('brand-kits/kit/logo.png')).toBe(false);

    const none = await lib.save(AM_DRAFT, { id: a.id, logo: null });
    expect(none.logo).toBeUndefined();
    expect(await lib.logoFile(none)).toBeNull();

    await lib.remove(b.id);
    expect((await lib.list()).kits.map((k) => k.id)).toEqual(['kit']);
    expect([...store.files.keys()].some((k) => k.startsWith('brand-kits/abebe-clinic'))).toBe(false);
  });

  it('skips a broken kit file and reports it', async () => {
    const store = new MemoryKitStore();
    const lib = new BrandKitLibrary(store, () => NOW);
    await lib.save(AM_DRAFT);
    await lib.save({ ...DEFAULT_DRAFT, clientName: 'Broken' });
    await store.writeText('brand-kits/broken/kit.json', '{"version":1');
    const r = await lib.list();
    expect(r.kits).toHaveLength(1);
    expect(r.errors[0]).toContain('Brand kit "broken"');
  });
});

describe('prefill from a brand kit', () => {
  const m = manifest();

  it('fills brand, logo slot and phone slot; leaves headline and price for the operator', () => {
    const kit = draftToKit(AM_DRAFT, 'kit', NOW, { file: 'logo.png', originalName: 'selam logo.png', type: 'image/png' });
    const p = projectFromKit(kit, m, '');
    expect(projectSchema.parse(p)).toEqual(p);
    expect(p.name).toBe('ሰላም ካፌ');
    expect(p.templateId).toBe('cafe-promo-01');
    expect(p.brand).toEqual({ name: 'ሰላም ካፌ', primary: '#8e44ad', secondary: '#f1c40f', font: 'Noto Sans Ethiopic', phone: '0911 23 45 67', address: 'ቦሌ፣ አዲስ አበባ', logoMediaId: BRAND_LOGO_MEDIA_ID, kitId: 'kit' });
    expect(kitOfProject(p, [kit])).toBe(kit);
    expect(kitOfProject(p, [])).toBeNull();
    expect(kitOfProject(projectFromKit(null, m, ''), [kit])).toBeNull();
    expect(p.media).toEqual([{ id: BRAND_LOGO_MEDIA_ID, path: 'media/brand-logo.png', kind: 'image', originalName: 'selam logo.png' }]);
    expect(p.slots).toEqual({ logo: { kind: 'media', mediaId: BRAND_LOGO_MEDIA_ID }, phone: { kind: 'text', value: '0911 23 45 67' } });
  });

  it('fills address and business-name slots when a template has them', () => {
    const extra = parseManifest({
      ...cafe,
      id: 'with-address',
      slots: [...cafe.slots, { key: 'address', type: 'text', fit: { width: 600, maxLines: 1, maxPx: 40, minPx: 24, wordSplit: false, overflow: 'shrink' } }, { key: 'businessName', type: 'text', fit: { width: 600, maxLines: 1, maxPx: 40, minPx: 24, wordSplit: false, overflow: 'shrink' } }],
    });
    if (!extra.ok) throw new Error(extra.error);
    const p = projectFromKit(draftToKit(AM_DRAFT, 'kit', NOW), extra.manifest, 'Selam December promo');
    expect(p.name).toBe('Selam December promo');
    expect(p.slots['address']).toEqual({ kind: 'text', value: 'ቦሌ፣ አዲስ አበባ' });
    expect(p.slots['businessName']).toEqual({ kind: 'text', value: 'ሰላም ካፌ' });
    expect(p.slots['logo']).toBeUndefined();
  });

  it('with no kit gives an empty project; a kit without phone leaves the phone slot empty', () => {
    expect(projectFromKit(null, m, '')).toEqual({ version: 1, name: 'New project', templateId: 'cafe-promo-01', media: [], slots: {} });
    const p = projectFromKit(draftToKit({ ...DEFAULT_DRAFT, clientName: 'Abebe' }, 'abebe', NOW), m, 'x');
    expect(p.slots).toEqual({});
  });

  it('the prefilled theme reaches the export spec, with the logo file', () => {
    const kit = draftToKit(AM_DRAFT, 'kit', NOW, { file: 'logo.png', originalName: 'selam logo.png', type: 'image/png' });
    const p = projectFromKit(kit, m, '');
    const logo = new File([new Uint8Array([1])], 'selam logo.png', { type: 'image/png' });
    const r = buildExportSpec(p, m, (id) => (id === BRAND_LOGO_MEDIA_ID ? logo : undefined));
    if (!r.ok) throw new Error(r.error);
    expect(r.spec.theme).toEqual({ primary: '#8e44ad', secondary: '#f1c40f', font: 'Noto Sans Ethiopic' });
    expect(r.spec.media.map((x) => x.slotKey)).toEqual(['logo']);
    expect(r.spec.text).toEqual({ phone: '0911 23 45 67' });
  });
});

describe('template gallery model', () => {
  const m = manifest();
  const other = (() => {
    const r = parseManifest({ ...cafe, id: 'wedding-01', name: 'A wedding recap', tags: ['event', 'wedding'] });
    if (!r.ok) throw new Error('bad');
    return r.manifest;
  })();

  it('filters by use case through tags and counts', () => {
    expect(matchesUseCase(m, 'restaurant')).toBe(true);
    expect(matchesUseCase(m, 'clinic')).toBe(false);
    expect(matchesUseCase(other, 'event-recap')).toBe(true);
    const entries = [{ manifest: m }, { manifest: other }];
    expect(filterTemplates(entries, 'all').map((e) => e.manifest.id)).toEqual(['wedding-01', 'cafe-promo-01']);
    expect(filterTemplates(entries, 'restaurant').map((e) => e.manifest.id)).toEqual(['cafe-promo-01']);
    expect(filterTemplates(entries, 'school')).toEqual([]);
    const counts = useCaseCounts([m, other]);
    expect(counts.get('all')).toBe(2);
    expect(counts.get('event-recap')).toBe(1);
    expect(counts.get('real-estate')).toBe(0);
  });

  it('loops a 3-second window on frame times inside the video', () => {
    expect(previewTime(m, 0)).toBe(0);
    expect(previewTime(m, 1.5)).toBe(1.5);
    expect(previewTime(m, PREVIEW_LENGTH_S + 0.5)).toBe(0.5);
    expect(previewTime(m, -0.5)).toBe(2.5);
    // The window is clamped so it ends on the last frame (29.967 s): it starts at 26.967 s.
    expect(previewTime(m, 1, 29)).toBeCloseTo((30 * 30 - 1) / 30 - 3 + 1, 5);
    for (let e = 0; e < 10; e += 0.37) {
      const t = previewTime(m, e, 5);
      expect(t).toBeGreaterThanOrEqual(5);
      expect(t).toBeLessThan(8);
      expect(Math.abs(t * 30 - Math.round(t * 30))).toBeLessThan(1e-9);
    }
  });

  it('preview inputs use example texts and the brand theme, with empty media', () => {
    const i = previewInputs(m, { primary: '#123456', font: 'Noto Sans Ethiopic' });
    expect(i.text).toEqual({ headline: 'Selam Cafe', price: '120 birr', phone: '0911 23 45 67' });
    expect(i.media).toEqual({});
    expect(i.theme.primary).toBe('#123456');
    expect(previewInputs(m).theme).toEqual(m.theme);
  });
});
