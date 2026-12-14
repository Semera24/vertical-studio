import { describe, expect, it } from 'vitest';
import type { MediaItem, VideoInfo } from '../src/media/model';
import { decideProxyPolicy } from '../src/media/proxy-policy';
import { chooseSource, isProxyReply, isProxyRequest, PROXY_SPEC, proxyEntryName, proxySize } from '../src/media/proxy-spec';

const info = (w: number, h: number): VideoInfo => ({
  kind: 'video', durationS: 5, codedWidth: h, codedHeight: w, rotation: 90, displayWidth: w, displayHeight: h,
  fps: 30, codec: 'avc', codecString: 'avc1.640033', hdr: false, hasAudio: true,
});
const item = (w: number, h: number, over: Partial<MediaItem> = {}): MediaItem => ({
  id: 'm', hash: 'v1-f-' + 'a'.repeat(64), name: 'c.mp4', sizeBytes: 1, kind: 'video', info: info(w, h), decodable: { ok: true }, warnings: [], ...over,
});

describe('proxy size (Q15)', () => {
  it('keeps the shape, fits 720x1280 (or 1280x720), uses even numbers', () => {
    expect(proxySize(2160, 3840)).toEqual({ width: 720, height: 1280 });
    expect(proxySize(3840, 2160)).toEqual({ width: 1280, height: 720 });
    expect(proxySize(1440, 1440)).toEqual({ width: 720, height: 720 });
    const odd = proxySize(2161, 3841);
    expect(odd.width % 2).toBe(0);
    expect(odd.height % 2).toBe(0);
    // Very tall source: limited by height.
    expect(proxySize(1200, 6000)).toEqual({ width: 256, height: 1280 });
  });

  it('never makes a proxy larger than the source', () => {
    expect(proxySize(600, 800)).toEqual({ width: 600, height: 800 });
  });

  it('the entry name changes when the spec changes', () => {
    expect(proxyEntryName(2160, 3840)).toBe('proxy-720x1280-k250.mp4');
    expect(proxyEntryName(2160, 3840, { ...PROXY_SPEC, keyFrameIntervalS: 0.5 })).not.toBe(proxyEntryName(2160, 3840));
  });
});

describe('chooseSource: proxy or original, in one place', () => {
  const on = { enabled: true };
  const off = { enabled: false };
  const mandatory = decideProxyPolicy({ seek4kMeanMs: 300, sequentialFps: 20 });

  it('export always reads the original', () => {
    expect(chooseSource(item(2160, 3840), 'export', on)).toEqual({ use: 'original' });
    expect(chooseSource(item(2160, 3840), 'export', off, mandatory)).toEqual({ use: 'original' });
  });

  it('preview of a 4K clip uses the proxy when the setting is on (proxies optional per Q13)', () => {
    expect(chooseSource(item(2160, 3840), 'preview', on)).toEqual({ use: 'proxy', entry: 'proxy-720x1280-k250.mp4' });
    expect(chooseSource(item(2160, 3840), 'preview', off)).toEqual({ use: 'original' });
  });

  it('when proxies are mandatory, the setting does not matter', () => {
    expect(chooseSource(item(2160, 3840), 'preview', off, mandatory).use).toBe('proxy');
  });

  it('1080p and smaller clips, images and undecodable clips use the original', () => {
    expect(chooseSource(item(1080, 1920), 'preview', on, mandatory)).toEqual({ use: 'original' });
    expect(chooseSource(item(2160, 3840, { info: { kind: 'image', displayWidth: 3000, displayHeight: 4000 }, kind: 'image' }), 'preview', on)).toEqual({ use: 'original' });
    expect(chooseSource(item(2160, 3840, { decodable: { ok: false, reason: 'unsupported-codec', message: 'x' } }), 'preview', on)).toEqual({ use: 'original' });
  });
});

describe('worker messages', () => {
  it('accepts only well-formed messages', () => {
    expect(isProxyReply({ type: 'progress', jobId: 1, progress: 0.5 })).toBe(true);
    expect(isProxyReply({ type: 'done', jobId: 1, data: new ArrayBuffer(1), ms: 1 })).toBe(true);
    expect(isProxyReply({ type: 'done', jobId: 1, data: 'x' })).toBe(false);
    expect(isProxyReply({ type: 'error', jobId: 1 })).toBe(false);
    expect(isProxyReply(null)).toBe(false);
    expect(isProxyRequest({ type: 'cancel', jobId: 2 })).toBe(true);
    expect(isProxyRequest({ type: 'start', jobId: 2, file: new Blob([]), width: 2, height: 2 })).toBe(true);
    expect(isProxyRequest({ type: 'start', jobId: 2, file: 'x', width: 2, height: 2 })).toBe(false);
  });
});
