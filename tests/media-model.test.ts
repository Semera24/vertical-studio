import { describe, expect, it } from 'vitest';
import { MediaCache, MemoryDirectory } from '../src/media/cache';
import { checkAudioDecodable, checkVideoDecodable } from '../src/media/decodable';
import { contentHash, FULL_HASH_LIMIT, hashRanges, isContentHash, SAMPLE_BYTES } from '../src/media/hash';
import {
  decodeFailureMessage,
  displaySize,
  mediaKindOf,
  meanLuma,
  normaliseRotation,
  qualityWarnings,
  toProjectMediaItem,
  WARN,
  type DecodeFailureReason,
  type MediaItem,
  type VideoInfo,
} from '../src/media/model';
import { clampTrim, defaultTrim, snapToFrame, trimLength, validateTrim } from '../src/media/trim';

const video = (over: Partial<VideoInfo> = {}): VideoInfo => ({
  kind: 'video',
  durationS: 10,
  codedWidth: 1920,
  codedHeight: 1080,
  rotation: 90,
  displayWidth: 1080,
  displayHeight: 1920,
  fps: 30,
  codec: 'avc',
  codecString: 'avc1.640028',
  hdr: false,
  hasAudio: true,
  ...over,
});

describe('rotation and display size', () => {
  it('a phone clip stored landscape with a 90° flag shows portrait', () => {
    expect(displaySize(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 });
    expect(displaySize(3840, 2160, 270)).toEqual({ width: 2160, height: 3840 });
    expect(displaySize(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 });
    expect(displaySize(1080, 1920, 0)).toEqual({ width: 1080, height: 1920 });
  });

  it('normalises any angle to 0, 90, 180 or 270', () => {
    expect([0, 90, 180, 270, 360, -90, 450, 89.6].map(normaliseRotation)).toEqual([0, 90, 180, 270, 0, 270, 90, 90]);
  });
});

describe('media kind', () => {
  it('uses the MIME type, then the extension', () => {
    expect(mediaKindOf('a.bin', 'video/mp4')).toBe('video');
    expect(mediaKindOf('IMG_0001.HEIC', 'image/heic')).toBe('image');
    expect(mediaKindOf('clip.MOV', '')).toBe('video');
    expect(mediaKindOf('voice.m4a', '')).toBe('audio');
    expect(mediaKindOf('notes.txt', 'text/plain')).toBe(null);
  });
});

describe('decodability (injected isConfigSupported)', () => {
  const hevc: VideoDecoderConfig = { codec: 'hvc1.2.4.L153.B0', codedWidth: 3840, codedHeight: 2160 };
  const avc: VideoDecoderConfig = { codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080 };
  const noHevc = async (c: VideoDecoderConfig) => ({ supported: !c.codec.startsWith('hvc1') });

  it('HEVC that the browser cannot decode gives a typed reason and a conversion hint', async () => {
    const r = await checkVideoDecodable(hevc, 'hevc', 'IMG_1234.MOV', noHevc);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('unsupported-codec');
    expect(r.message).toContain('HEVC');
    expect(r.message).toContain('H.264');
    expect(r.message).toContain('IMG_1234.MOV');
  });

  it('H.264 the browser accepts is ok', async () => {
    expect(await checkVideoDecodable(avc, 'avc', 'a.mp4', noHevc)).toEqual({ ok: true });
  });

  it('no WebCodecs, no config, or a throwing check are all clear failures', async () => {
    const none = await checkVideoDecodable(avc, 'avc', 'a.mp4', null);
    expect(none.ok === false && none.reason).toBe('no-webcodecs');
    const noConfig = await checkVideoDecodable(null, null, 'a.mp4', noHevc);
    expect(noConfig.ok === false && noConfig.reason).toBe('unknown-codec');
    const throws = await checkVideoDecodable(avc, 'avc', 'a.mp4', async () => {
      throw new TypeError('bad config');
    });
    expect(throws.ok === false && throws.reason).toBe('unsupported-codec');
    const audio = await checkAudioDecodable({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2 }, 'aac', 'v.m4a', async () => ({ supported: false }));
    expect(audio.ok === false && audio.message).toContain('AAC');
  });

  it('every failure reason has a non-empty plain message', () => {
    const reasons: DecodeFailureReason[] = ['no-webcodecs', 'unreadable-file', 'no-track', 'unknown-codec', 'unsupported-codec', 'unsupported-file-type'];
    for (const r of reasons) expect(decodeFailureMessage(r, 'vp9', 'x.webm').length).toBeGreaterThan(20);
  });
});

describe('quality warnings', () => {
  const codes = (w: { code: string }[]) => w.map((x) => x.code);

  it('a good portrait clip has no warnings', () => {
    expect(qualityWarnings({ info: video(), sizeBytes: 50e6, sampleLumas: [0.5, 0.4, 0.6] })).toEqual([]);
  });

  it('flags horizontal, too short, very dark and very large', () => {
    expect(codes(qualityWarnings({ info: video({ rotation: 0, displayWidth: 1920, displayHeight: 1080 }), sizeBytes: 1, sampleLumas: [] }))).toEqual(['horizontal']);
    expect(codes(qualityWarnings({ info: video({ durationS: 0.6 }), sizeBytes: 1, sampleLumas: [] }))).toEqual(['too-short']);
    expect(codes(qualityWarnings({ info: video(), sizeBytes: 1, sampleLumas: [0.05, 0.1, 0.12] }))).toEqual(['very-dark']);
    expect(codes(qualityWarnings({ info: video(), sizeBytes: WARN.maxBytes + 1, sampleLumas: [] }))).toEqual(['very-large']);
    expect(codes(qualityWarnings({ info: video({ displayWidth: 4320, displayHeight: 7680 }), sizeBytes: 1, sampleLumas: [] }))).toEqual(['very-large']);
  });

  it('a 1 s clip is not too short; images never get a duration warning', () => {
    expect(qualityWarnings({ info: video({ durationS: 1 }), sizeBytes: 1, sampleLumas: [] })).toEqual([]);
    expect(qualityWarnings({ info: { kind: 'image', displayWidth: 1080, displayHeight: 1350 }, sizeBytes: 1, sampleLumas: [0.5] })).toEqual([]);
  });

  it('meanLuma: black is 0, white is 1, pure green is about 0.72', () => {
    expect(meanLuma([0, 0, 0, 255, 0, 0, 0, 255])).toBe(0);
    expect(meanLuma([255, 255, 255, 255])).toBeCloseTo(1, 6);
    expect(meanLuma([0, 255, 0, 255])).toBeCloseTo(0.7152, 4);
    expect(meanLuma([])).toBe(0);
  });
});

describe('trim', () => {
  it('validates in and out points against the clip and the slot', () => {
    expect(validateTrim({ inS: 1, outS: 5 }, { durationS: 10 })).toEqual({ ok: true, trim: { inS: 1, outS: 5 } });
    expect(validateTrim({ inS: -1, outS: 5 }, { durationS: 10 }).ok).toBe(false);
    expect(validateTrim({ inS: 1, outS: 11 }, { durationS: 10 }).ok).toBe(false);
    expect(validateTrim({ inS: 5, outS: 5 }, { durationS: 10 }).ok).toBe(false);
    expect(validateTrim({ inS: 5, outS: 5 + 1 / 30 }, { durationS: 10 }).ok).toBe(true);
    expect(validateTrim({ inS: 0, outS: 8 }, { durationS: 10, maxLengthS: 7 }).ok).toBe(false);
    expect(validateTrim({ inS: 1, outS: 8.0000000001 }, { durationS: 10, maxLengthS: 7 }).ok).toBe(true);
    expect(validateTrim({ inS: Number.NaN, outS: 1 }, { durationS: 10 }).ok).toBe(false);
  });

  it('the default trim is the start of the clip, cut to the slot limit', () => {
    expect(defaultTrim({ durationS: 10 })).toEqual({ inS: 0, outS: 10 });
    expect(defaultTrim({ durationS: 10, maxLengthS: 7 })).toEqual({ inS: 0, outS: 7 });
    expect(defaultTrim({ durationS: 3, maxLengthS: 7 })).toEqual({ inS: 0, outS: 3 });
  });

  it('clampTrim always returns a valid trim and keeps the point the operator did not move', () => {
    const limits = { durationS: 10, maxLengthS: 7 };
    expect(clampTrim({ inS: 2, outS: 12 }, limits, 'out')).toEqual({ inS: 3, outS: 10 });
    expect(clampTrim({ inS: 2, outS: 12 }, limits, 'in')).toEqual({ inS: 2, outS: 9 });
    expect(clampTrim({ inS: 6, outS: 4 }, limits, 'in').outS).toBeCloseTo(6 + 1 / 30, 9);
    const cases = [
      { inS: -5, outS: 50 },
      { inS: 9.99, outS: 9.99 },
      { inS: Number.NaN, outS: Number.NaN },
      { inS: 10, outS: 0 },
    ];
    for (const t of cases) {
      for (const edited of ['in', 'out'] as const) {
        const r = clampTrim(t, limits, edited);
        expect(validateTrim(r, limits).ok, JSON.stringify({ t, edited, r })).toBe(true);
      }
    }
    expect(trimLength(clampTrim({ inS: 0, outS: 0.5 }, { durationS: 0.5 }))).toBeCloseTo(0.5, 9);
  });

  it('snaps to frame boundaries', () => {
    expect(snapToFrame(1.01)).toBeCloseTo(1, 9);
    expect(snapToFrame(1.02)).toBeCloseTo(31 / 30, 9);
  });
});

describe('content hash', () => {
  it('small files are hashed whole; big files by size and three samples', () => {
    expect(hashRanges(100)).toEqual([[0, 100]]);
    const big = 100 * 1024 * 1024;
    const r = hashRanges(big);
    expect(r).toHaveLength(3);
    expect(r[0]).toEqual([0, SAMPLE_BYTES]);
    expect(r[2]).toEqual([big - SAMPLE_BYTES, big]);
    expect(hashRanges(FULL_HASH_LIMIT)).toEqual([[0, FULL_HASH_LIMIT]]);
  });

  it('same bytes give the same key, different bytes a different key', async () => {
    const a = await contentHash(new Blob(['hello world']));
    expect(a).toBe(await contentHash(new Blob(['hello ', 'world'])));
    expect(a).not.toBe(await contentHash(new Blob(['hello worle'])));
    expect(isContentHash(a)).toBe(true);
    expect(a.startsWith('v1-f-')).toBe(true);
  });

  it('a big file uses the sampled key and notices a change in the middle', async () => {
    const size = FULL_HASH_LIMIT + 1024;
    const bytes = new Uint8Array(size);
    const h1 = await contentHash(new Blob([bytes]));
    bytes[Math.floor(size / 2)] = 7;
    const h2 = await contentHash(new Blob([bytes]));
    expect(h1.startsWith('v1-s-')).toBe(true);
    expect(h1).not.toBe(h2);
  });
});

describe('media cache (MemoryDirectory, same calls as OPFS)', () => {
  it('stores and reads entries by hash; a missing entry is null', async () => {
    const cache = new MediaCache(new MemoryDirectory());
    const hash = await contentHash(new Blob(['clip']));
    expect(await cache.get(hash, 'probe.json')).toBeNull();
    await cache.putJson(hash, 'probe.json', { a: 1 });
    expect(await cache.getJson(hash, 'probe.json')).toEqual({ a: 1 });
    await cache.put(hash, 'proxy-540x960.mp4', new Blob([new Uint8Array([1, 2, 3])]));
    expect((await cache.get(hash, 'proxy-540x960.mp4'))?.size).toBe(3);
    await cache.remove(hash);
    expect(await cache.has(hash, 'probe.json')).toBe(false);
    await cache.remove(hash); // removing twice is fine
  });

  it('rejects keys and names that could leave the cache folder', async () => {
    const cache = new MediaCache(new MemoryDirectory());
    const hash = await contentHash(new Blob(['clip']));
    await expect(cache.put('../x', 'a', 'x')).rejects.toThrow();
    await expect(cache.put(hash, '../a', 'x')).rejects.toThrow();
    await expect(cache.put(hash, 'a/b', 'x')).rejects.toThrow();
  });

  it('a broken JSON entry reads as missing', async () => {
    const cache = new MediaCache(new MemoryDirectory());
    const hash = await contentHash(new Blob(['clip']));
    await cache.put(hash, 'probe.json', '{not json');
    expect(await cache.getJson(hash, 'probe.json')).toBeNull();
  });
});

describe('project file conversion', () => {
  it('saves the displayed size and duration, not the coded size', () => {
    const item: MediaItem = {
      id: 'm1',
      hash: 'v1-f-' + '0'.repeat(64),
      name: 'IMG_1.MOV',
      sizeBytes: 10,
      kind: 'video',
      info: video(),
      decodable: { ok: true },
      warnings: [],
      trim: { inS: 0, outS: 10 },
    };
    expect(toProjectMediaItem(item, 'media/IMG_1.MOV')).toEqual({
      id: 'm1',
      path: 'media/IMG_1.MOV',
      kind: 'video',
      originalName: 'IMG_1.MOV',
      durationS: 10,
      width: 1080,
      height: 1920,
    });
  });
});
