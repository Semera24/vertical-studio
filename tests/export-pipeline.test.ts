import { describe, expect, it } from 'vitest';
import {
  addCounts,
  allClosed,
  canReuseChunks,
  EMPTY_COUNTS,
  finishedPrefix,
  formatExportLog,
  isExportReply,
  isExportRequest,
  planChunks,
  type ExportLog,
} from '../src/export/job';
import { buildExportSpec, CHUNK_FRAMES } from '../src/export/project-inputs';
import { ExportQueue } from '../src/export/queue';
import { newProject, type Project } from '../src/project/schema';
import { parseManifest, type Manifest } from '../src/templates/manifest';
import cafeJson from '../src/templates/cafe-promo-01/manifest.json';

function cafe(): Manifest {
  const r = parseManifest(cafeJson);
  if (!r.ok) throw new Error(r.error);
  return r.manifest;
}

describe('chunks (Q17)', () => {
  it('splits frames into chunks that start with a key frame', () => {
    expect(planChunks(150, 60)).toEqual([
      { index: 0, firstFrame: 0, frames: 60 },
      { index: 1, firstFrame: 60, frames: 60 },
      { index: 2, firstFrame: 120, frames: 30 },
    ]);
    expect(planChunks(0, 60)).toEqual([]);
    expect(() => planChunks(10, 0)).toThrow();
    expect(planChunks(900, CHUNK_FRAMES)).toHaveLength(15);
  });

  it('a retry starts after the last chunk finished in order', () => {
    const done = new Map([[0, []], [1, []], [3, []]]);
    expect(finishedPrefix(done, 5)).toBe(2);
    expect(finishedPrefix(new Map(), 5)).toBe(0);
  });

  it('kept chunks are reused only with an identical encoder configuration', () => {
    const a = { codec: 'avc1.640028', description: new Uint8Array([1, 2, 3]).buffer };
    expect(canReuseChunks(a, { codec: 'avc1.640028', description: new Uint8Array([1, 2, 3]).buffer })).toBe(true);
    expect(canReuseChunks(a, { codec: 'avc1.640028', description: new Uint8Array([1, 2, 4]).buffer })).toBe(false);
    expect(canReuseChunks(a, { codec: 'avc1.64002a', description: new Uint8Array([1, 2, 3]).buffer })).toBe(false);
    expect(canReuseChunks(null, a)).toBe(false);
  });
});

describe('closing every frame', () => {
  it('counts add up and allClosed spots a leak', () => {
    const c = { ...EMPTY_COUNTS, videoFramesOpened: 3, videoFramesClosed: 3, audioDataOpened: 2, audioDataClosed: 2 };
    expect(allClosed(addCounts(c, c))).toBe(true);
    expect(allClosed({ ...c, samplesOpened: 1 })).toBe(false);
  });

  it('the timing log names every phase and the close counts', () => {
    const log: ExportLog = {
      jobId: 7, templateId: 'cafe-promo-01', frames: 150, durationS: 5, attempts: 2, reusedChunks: 1,
      mixMs: 10, openMediaMs: 20, audioEncodeMs: 30, videoMs: 3000, muxMs: 40, totalMs: 3100,
      chunks: [{ index: 0, frames: 60, ms: 1200 }], counts: { ...EMPTY_COUNTS, videoFramesOpened: 150, videoFramesClosed: 150 }, outputBytes: 2_000_000,
    };
    const text = formatExportLog(log);
    for (const s of ['Export #7', 'audio mix 10 ms', 'video 3000 ms (50.0 frames/s)', 'attempts 2, chunks reused 1', 'VideoFrames 150/150 closed', 'chunk 0: 60 frames']) {
      expect(text).toContain(s);
    }
  });
});

describe('worker messages', () => {
  it('guards accept well-formed messages only', () => {
    expect(isExportReply({ type: 'progress', jobId: 1, framesDone: 1, totalFrames: 2 })).toBe(true);
    expect(isExportReply({ type: 'chunk', jobId: 1, index: 0, packets: [], config: null })).toBe(true);
    expect(isExportReply({ type: 'error', jobId: 1, code: 'unsupported', message: 'x', counts: EMPTY_COUNTS })).toBe(true);
    expect(isExportReply({ type: 'error', jobId: 1 })).toBe(false);
    expect(isExportReply({ type: 'nope', jobId: 1 })).toBe(false);
    expect(isExportRequest({ type: 'cancel', jobId: 1 })).toBe(true);
    expect(isExportRequest({ type: 'start', jobId: 1, spec: {}, audio: {}, startChunk: 0 })).toBe(true);
    expect(isExportRequest({ type: 'start', jobId: 1, spec: {} })).toBe(false);
  });
});

describe('export queue: one running, others waiting', () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it('runs jobs one at a time, in order', async () => {
    const gates = [deferred<string>(), deferred<string>(), deferred<string>()];
    const started: number[] = [];
    const queue = new ExportQueue<number, string>((job) => {
      started.push(job);
      return gates[job]?.promise ?? Promise.resolve('x');
    });
    const ids = [queue.add(0), queue.add(1), queue.add(2)];
    await Promise.resolve();
    expect(started).toEqual([0]);
    expect(queue.list().map((e) => e.state)).toEqual(['running', 'waiting', 'waiting']);
    gates[0]?.resolve('a');
    await queue.whenFinished(ids[0] ?? 0);
    await new Promise((r) => setTimeout(r, 0));
    expect(started).toEqual([0, 1]);
    gates[1]?.reject(new Error('boom'));
    gates[2]?.resolve('c');
    const last = await queue.whenFinished(ids[2] ?? 0);
    expect(last.state).toBe('done');
    expect(last.result).toBe('c');
    expect(queue.list().map((e) => e.state)).toEqual(['done', 'failed', 'done']);
    expect(queue.list()[1]?.error).toBe('boom');
  });

  it('cancels a waiting job without running it, and aborts the running one', async () => {
    const started: number[] = [];
    const queue = new ExportQueue<number, string>((job, signal, onProgress) => {
      started.push(job);
      onProgress(0.5);
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
        if (job !== 0) resolve('ok');
      });
    });
    const a = queue.add(0);
    const b = queue.add(1);
    const c = queue.add(2);
    await Promise.resolve();
    expect(queue.cancel(b)).toBe(true);
    expect(queue.list()[0]?.progress).toBe(0.5);
    expect(queue.cancel(a)).toBe(true);
    expect((await queue.whenFinished(a)).state).toBe('canceled');
    expect((await queue.whenFinished(c)).state).toBe('done');
    expect(started).toEqual([0, 2]);
    expect(queue.list().map((e) => e.state)).toEqual(['canceled', 'canceled', 'done']);
    expect(queue.cancel(c)).toBe(false);
  });
});

describe('project -> export spec', () => {
  const blob = new Blob(['x']);
  function project(over: Partial<Project> = {}): Project {
    return {
      ...newProject('Test', 'cafe-promo-01'),
      media: [
        { id: 'v1', path: 'media/a.mp4', kind: 'video', originalName: 'a.mp4' },
        { id: 'p1', path: 'media/b.png', kind: 'image', originalName: 'b.png' },
        { id: 'logo', path: 'media/logo.png', kind: 'image', originalName: 'logo.png' },
        { id: 's1', path: 'media/voice.m4a', kind: 'audio', originalName: 'voice.m4a' },
      ],
      slots: {
        clip1: { kind: 'media', mediaId: 'v1', trimStartS: 1.5, focus: { x: 0.2, y: 0.5 } },
        clip2: { kind: 'media', mediaId: 'p1' },
        headline: { kind: 'text', value: 'ቡና Selam' },
        price: { kind: 'text', value: '   ' },
      },
      ...over,
    };
  }

  it('maps slots, trims, focus and text; blank text and empty slots stay empty', () => {
    const r = buildExportSpec(project(), cafe(), () => blob);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.spec.media.map((m) => [m.slotKey, m.kind, m.trimStartS])).toEqual([['clip1', 'video', 1.5], ['clip2', 'image', 0]]);
    expect(r.spec.focus).toEqual({ clip1: { x: 0.2, y: 0.5 } });
    expect(r.spec.text).toEqual({ headline: 'ቡና Selam' });
    expect(r.spec.durationS).toBe(30);
    expect(r.spec.fps).toBe(30);
    expect(r.spec.transition).toEqual(cafe().transition);
  });

  it('a 5-second export and the brand kit (theme and logo)', () => {
    const r = buildExportSpec(project({ brand: { name: 'Selam', primary: '#112233', font: 'Noto Sans Ethiopic', logoMediaId: 'logo' } }), cafe(), () => blob, { durationS: 5 });
    expect(r.ok && r.spec.durationS).toBe(5);
    expect(r.ok && r.spec.theme.primary).toBe('#112233');
    expect(r.ok && r.spec.media.some((m) => m.slotKey === 'logo')).toBe(true);
  });

  it('a missing file is a clear error naming it', () => {
    const r = buildExportSpec(project(), cafe(), (id) => (id === 'v1' ? undefined : blob));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('a.mp4');
  });

  it('a sound file in a picture slot is refused', () => {
    const r = buildExportSpec(project({ slots: { clip1: { kind: 'media', mediaId: 's1' } } }), cafe(), () => blob);
    expect(!r.ok && r.error).toMatch(/sound file/);
  });

  it('an empty project still gives a valid spec (the template draws its empty-slot version)', () => {
    const r = buildExportSpec(newProject('Empty', 'cafe-promo-01'), cafe(), () => undefined);
    expect(r.ok && r.spec.media).toEqual([]);
  });
});
