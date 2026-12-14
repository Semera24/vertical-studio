import { describe, expect, it } from 'vitest';
import { createStore, editorReducer, exportBlockers, initialState, lastFrameTime, type EditorState } from '../src/app/editor/store';
import { appendClip, clipList, clipTrim, moveClip, removeClip, removeMediaEverywhere, stripEntries, trimClip, writeClipList } from '../src/app/editor/timeline';
import type { MediaItem as LibraryItem } from '../src/media/model';
import { newProject, projectSchema, type Project } from '../src/project/schema';
import { parseManifest, type Manifest } from '../src/templates/manifest';
import cafeJson from '../src/templates/cafe-promo-01/manifest.json';

function cafe(): Manifest {
  const r = parseManifest(cafeJson);
  if (!r.ok) throw new Error(r.error);
  return r.manifest;
}
const M = cafe();
const base = (): Project => newProject('Selam Cafe', 'cafe-promo-01');

function withMedia(p: Project, ids: string[]): Project {
  return { ...p, media: ids.map((id) => ({ id, path: `media/${id}.mp4`, kind: 'video' as const, originalName: `${id}.mp4`, durationS: 10 })) };
}

function ok<T>(r: { ok: true; project: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

const keys = (p: Project) => clipList(p, M).map((c) => c.mediaId);

describe('slot-to-timeline mapping (Q18)', () => {
  it('clips fill the media slots in order', () => {
    let p = withMedia(base(), ['a', 'b', 'c']);
    p = ok(appendClip(p, M, 'a'));
    p = ok(appendClip(p, M, 'b'));
    p = ok(appendClip(p, M, 'c'));
    expect(Object.keys(p.slots).sort()).toEqual(['clip1', 'clip2', 'clip3']);
    expect(keys(p)).toEqual(['a', 'b', 'c']);
  });

  it('a fifth clip is refused for a four-slot template', () => {
    let p = withMedia(base(), ['a', 'b', 'c', 'd', 'e']);
    for (const id of ['a', 'b', 'c', 'd']) p = ok(appendClip(p, M, id));
    const r = appendClip(p, M, 'e');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/4 clip slots/);
  });

  it('removing compacts; moving reorders', () => {
    let p = withMedia(base(), ['a', 'b', 'c']);
    for (const id of ['a', 'b', 'c']) p = ok(appendClip(p, M, id));
    const removed = ok(removeClip(p, M, 0));
    expect(keys(removed)).toEqual(['b', 'c']);
    expect(removed.slots['clip3']).toBeUndefined();
    expect(keys(ok(moveClip(p, M, 0, 2)))).toEqual(['b', 'c', 'a']);
    expect(keys(ok(moveClip(p, M, 2, 0)))).toEqual(['c', 'a', 'b']);
    expect(keys(ok(moveClip(p, M, 1, 99)))).toEqual(['a', 'c', 'b']);
    expect(moveClip(p, M, 5, 0).ok).toBe(false);
  });

  it('text and logo slots are never touched by strip edits', () => {
    let p: Project = { ...withMedia(base(), ['a', 'logo']), slots: { headline: { kind: 'text', value: 'ቡና' }, logo: { kind: 'media', mediaId: 'logo' } } };
    p = ok(appendClip(p, M, 'a'));
    p = ok(removeClip(p, M, 0));
    expect(p.slots['headline']).toEqual({ kind: 'text', value: 'ቡና' });
    expect(p.slots['logo']).toEqual({ kind: 'media', mediaId: 'logo' });
  });

  it('trims are kept valid: inside the clip and at most the slot length (7 s)', () => {
    let p = withMedia(base(), ['a']);
    p = ok(appendClip(p, M, 'a'));
    p = ok(trimClip(p, M, 0, { inS: 2, outS: 20 }, 10, 'in'));
    expect(clipList(p, M)[0]).toMatchObject({ trimStartS: 2, trimEndS: 9 });
    p = ok(trimClip(p, M, 0, { inS: 0, outS: 10 }, 10, 'out'));
    expect(clipList(p, M)[0]).toMatchObject({ trimStartS: 3, trimEndS: 10 });
    const slot = M.slots[0];
    if (slot?.type !== 'media') throw new Error('expected a media slot');
    expect(clipTrim({ kind: 'media', mediaId: 'a' }, slot, 10)).toEqual({ inS: 0, outS: 7 });
    expect(clipTrim({ kind: 'media', mediaId: 'a' }, slot, 3)).toEqual({ inS: 0, outS: 3 });
  });

  it('strip entries use the template windows, or equal shares', () => {
    let p = withMedia(base(), ['a', 'b']);
    p = ok(appendClip(p, M, 'a'));
    p = ok(appendClip(p, M, 'b'));
    const equal = stripEntries(p, M, null, 26);
    expect(equal.map((e) => e.window)).toEqual([{ startS: 0, endS: 13 }, { startS: 13, endS: 26 }, null, null]);
    const fromTemplate = stripEntries(p, M, [{ slotKey: 'clip1', startS: 0, endS: 10 }, { slotKey: 'clip2', startS: 10, endS: 26 }]);
    expect(fromTemplate[1]?.window).toEqual({ startS: 10, endS: 26 });
  });

  it('removing a media file clears it everywhere and the project stays valid', () => {
    let p: Project = { ...withMedia(base(), ['a', 'b', 'logo']), brand: { name: 'S', primary: '#112233', font: 'Noto Sans Ethiopic', logoMediaId: 'logo' } };
    p = ok(appendClip(p, M, 'a'));
    p = ok(appendClip(p, M, 'b'));
    p = { ...p, slots: { ...p.slots, logo: { kind: 'media', mediaId: 'logo' } } };
    const q = removeMediaEverywhere(removeMediaEverywhere(p, M, 'a'), M, 'logo');
    expect(keys(q)).toEqual(['b']);
    expect(q.slots['logo']).toBeUndefined();
    expect(q.brand?.logoMediaId).toBeUndefined();
    expect(projectSchema.safeParse(q).success).toBe(true);
  });

  it('writeClipList with too many clips is an error', () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ kind: 'media' as const, mediaId: `m${i}` }));
    expect(writeClipList(base(), M, five).ok).toBe(false);
  });
});

function item(id: string, ok = true): LibraryItem {
  return {
    id,
    hash: 'v1-f-' + '0'.repeat(64),
    name: `${id}.mp4`,
    sizeBytes: 1,
    kind: 'video',
    info: { kind: 'video', durationS: 12, codedWidth: 1920, codedHeight: 1080, rotation: 90, displayWidth: 1080, displayHeight: 1920, fps: 30, codec: 'avc', codecString: 'avc1.640028', hdr: false, hasAudio: true },
    decodable: ok ? { ok: true } : { ok: false, reason: 'unsupported-codec', message: 'HEVC cannot be played here.' },
    warnings: [],
  };
}

function run(state: EditorState, ...actions: Parameters<typeof editorReducer>[1][]): EditorState {
  return actions.reduce(editorReducer, state);
}

describe('editor store (Q18)', () => {
  const start = () => initialState(base(), M);

  it('adding media marks it probing, then ready with the displayed size saved', () => {
    const s = run(start(), { type: 'media/added', id: 'a', path: 'media/a.mp4', kind: 'video', name: 'a.mp4' }, { type: 'media/probed', id: 'a', item: item('a') });
    expect(s.media['a']?.state).toBe('ready');
    expect(s.project.media[0]).toMatchObject({ id: 'a', durationS: 12, width: 1080, height: 1920 });
    expect(s.revision).toBe(2);
    expect(s.saveStatus.state).toBe('unsaved');
  });

  it('an undecodable clip cannot go on the strip, with the reason shown', () => {
    const s = run(start(), { type: 'media/added', id: 'h', path: 'media/h.mov', kind: 'video', name: 'h.mov' }, { type: 'media/probed', id: 'h', item: item('h', false) }, { type: 'clip/append', mediaId: 'h' });
    expect(clipList(s.project, M)).toEqual([]);
    expect(s.notice).toMatch(/HEVC/);
  });

  it('append, trim, move, remove through actions', () => {
    let s = run(
      start(),
      { type: 'media/added', id: 'a', path: 'media/a.mp4', kind: 'video', name: 'a.mp4' },
      { type: 'media/added', id: 'b', path: 'media/b.mp4', kind: 'video', name: 'b.mp4' },
      { type: 'media/probed', id: 'a', item: item('a') },
      { type: 'media/probed', id: 'b', item: item('b') },
      { type: 'clip/append', mediaId: 'a' },
      { type: 'clip/append', mediaId: 'b' },
    );
    expect(s.selectedClip).toBe(1);
    s = run(s, { type: 'clip/trim', index: 0, trim: { inS: 1, outS: 30 }, edited: 'in' });
    expect(clipList(s.project, M)[0]).toMatchObject({ trimStartS: 1, trimEndS: 8 });
    s = run(s, { type: 'clip/move', from: 0, to: 1 });
    expect(keys(s.project)).toEqual(['b', 'a']);
    expect(s.selectedClip).toBe(1);
    s = run(s, { type: 'clip/remove', index: 0 });
    expect(keys(s.project)).toEqual(['a']);
  });

  it('text slots: empty text removes the value', () => {
    let s = run(start(), { type: 'slot/text', key: 'headline', value: 'ሰላም' });
    expect(s.project.slots['headline']).toEqual({ kind: 'text', value: 'ሰላም' });
    s = run(s, { type: 'slot/text', key: 'headline', value: '' });
    expect(s.project.slots['headline']).toBeUndefined();
  });

  it('playhead: snaps to frames, stays inside the video, arrows step one frame', () => {
    let s = run(start(), { type: 'playhead/set', t: 1.01 });
    expect(s.playheadS).toBeCloseTo(1, 9);
    s = run(s, { type: 'playhead/step', frames: 1 });
    expect(s.playheadS).toBeCloseTo(31 / 30, 9);
    s = run(s, { type: 'playhead/set', t: 999 });
    expect(s.playheadS).toBeCloseTo(lastFrameTime(s), 9);
    expect(lastFrameTime(s)).toBeCloseTo(899 / 30, 9);
    s = run(s, { type: 'playhead/step', frames: 1 });
    expect(s.playheadS).toBeCloseTo(899 / 30, 9);
    s = run(s, { type: 'playhead/set', t: -5 }, { type: 'playhead/step', frames: -1 });
    expect(s.playheadS).toBe(0);
    expect(run(s, { type: 'playhead/set', t: Number.NaN }).playheadS).toBe(0);
  });

  it('space at the end restarts playback from the start', () => {
    const s = run(start(), { type: 'playhead/set', t: 999 }, { type: 'play/toggle' });
    expect(s.playing).toBe(true);
    expect(s.playheadS).toBe(0);
    expect(run(s, { type: 'play/toggle' }).playing).toBe(false);
    expect(run(s, { type: 'playhead/step', frames: 1 }).playing).toBe(false);
  });

  it('export blockers explain why Export is disabled', () => {
    const required: Manifest = { ...M, slots: M.slots.map((sl) => (sl.key === 'headline' ? { ...sl, required: true } : sl)) };
    let s = initialState(base(), required);
    expect(exportBlockers(s)).toEqual(['"headline" is required and still empty.']);
    s = run(s, { type: 'slot/text', key: 'headline', value: '   ' });
    expect(exportBlockers(s)).toHaveLength(1);
    s = run(s, { type: 'slot/text', key: 'headline', value: 'Selam' });
    expect(exportBlockers(s)).toEqual([]);
    s = run(s, { type: 'media/added', id: 'a', path: 'media/a.mp4', kind: 'video', name: 'a.mp4' }, { type: 'clip/append', mediaId: 'a' });
    expect(exportBlockers(s)).toEqual(['"a.mp4" is still being read.']);
    expect(exportBlockers(s, false)).toContain('This browser cannot export video (see the startup checks).');
    s = run(s, { type: 'media/probed', id: 'a', item: item('a') }, { type: 'export/status', status: { state: 'running', progress: 0 } });
    expect(exportBlockers(s)).toEqual(['An export is already running.']);
  });

  it('a project loaded from disk whose files are not added yet blocks export with the file name', () => {
    let p = withMedia(base(), ['a']);
    p = ok(appendClip(p, M, 'a'));
    const s = run(start(), { type: 'project/loaded', project: p });
    expect(exportBlockers(s)).toEqual(['"a.mp4" is not loaded in this session; add the file again.']);
  });

  it('the store notifies subscribers only on change', () => {
    const store = createStore(start());
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.dispatch({ type: 'safeZone/set', value: 'tiktok' });
    store.dispatch({ type: 'media/added', id: 'a', path: 'media/a.mp4', kind: 'video', name: 'a.mp4' });
    store.dispatch({ type: 'media/added', id: 'a', path: 'media/a.mp4', kind: 'video', name: 'a.mp4' }); // duplicate: no change
    off();
    store.dispatch({ type: 'safeZone/set', value: 'off' });
    expect(calls).toBe(2);
    expect(store.getState().safeZone).toBe('off');
  });
});

describe('watermark flag (Q21)', () => {
  it('turns on and off and marks the project changed', async () => {
    const { createStore, initialState } = await import('../src/app/editor/store');
    const { newProject } = await import('../src/project/schema');
    const { parseManifest } = await import('../src/templates/manifest');
    const cafeJson = (await import('../src/templates/cafe-promo-01/manifest.json')).default;
    const r = parseManifest(cafeJson);
    if (!r.ok) throw new Error(r.error);
    const store = createStore(initialState(newProject('x', r.manifest.id), r.manifest));
    store.dispatch({ type: 'project/watermark', on: true });
    expect(store.getState().project.watermark).toBe(true);
    expect(store.getState().saveStatus.state).toBe('unsaved');
    store.dispatch({ type: 'project/watermark', on: false });
    expect('watermark' in store.getState().project).toBe(false);
  });
});
