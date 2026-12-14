// Browser side of the media model: reads a File with Mediabunny and WebCodecs and
// fills in MediaInfo, Decodability and quality warnings. Never fails silently:
// every problem comes back as a typed reason plus a plain-language message.

import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';
import { type MediaCache } from './cache';
import { browserAudioCheck, browserVideoCheck, checkAudioDecodable, checkVideoDecodable } from './decodable';
import { contentHash } from './hash';
import {
  decodeFailure,
  displaySize,
  mediaKindOf,
  meanLuma,
  normaliseRotation,
  qualityWarnings,
  type Decodability,
  type MediaInfo,
  type MediaItem,
  type MediaKind,
  type QualityWarning,
  type VideoInfo,
} from './model';
import { defaultTrim } from './trim';

export interface ProbeResult {
  kind: MediaKind | null;
  info: MediaInfo | null;
  decodable: Decodability;
  warnings: QualityWarning[];
  sampleLumas: number[];
}

/** Probe results are cached under this entry name. */
export const PROBE_ENTRY = 'probe.json';
const SAMPLE_SIZE = 32;

function lumaOf(draw: (ctx: OffscreenCanvasRenderingContext2D) => void): number | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(SAMPLE_SIZE, SAMPLE_SIZE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  draw(ctx);
  return meanLuma(ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data);
}

async function probeImage(file: Blob, name: string): Promise<ProbeResult> {
  let bitmap: ImageBitmap;
  try {
    // imageOrientation 'from-image' applies the EXIF rotation, so the size is the displayed one.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return { kind: 'image', info: null, decodable: decodeFailure('unreadable-file', null, name), warnings: [], sampleLumas: [] };
  }
  try {
    const info: MediaInfo = { kind: 'image', displayWidth: bitmap.width, displayHeight: bitmap.height };
    const luma = lumaOf((ctx) => ctx.drawImage(bitmap, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE));
    const sampleLumas = luma === null ? [] : [luma];
    return { kind: 'image', info, decodable: { ok: true }, warnings: qualityWarnings({ info, sizeBytes: file.size, sampleLumas }), sampleLumas };
  } finally {
    bitmap.close();
  }
}

/** Mean luma of frames at 10 %, 50 % and 90 % of the clip. Closes every sample. */
async function sampleVideoLumas(sink: VideoSampleSink, start: number, durationS: number): Promise<number[]> {
  const times = [0.1, 0.5, 0.9].map((f) => start + f * durationS);
  const out: number[] = [];
  for await (const sample of sink.samplesAtTimestamps(times)) {
    if (!sample) continue;
    try {
      const luma = lumaOf((ctx) => sample.draw(ctx, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE));
      if (luma !== null) out.push(luma);
    } finally {
      sample.close();
    }
  }
  return out;
}

async function probeAv(file: Blob, name: string, kind: 'video' | 'audio', sampleFrames: boolean): Promise<ProbeResult> {
  const fail = (reason: 'unreadable-file' | 'no-track', codec: string | null = null): ProbeResult => ({
    kind,
    info: null,
    decodable: decodeFailure(reason, codec, name),
    warnings: [],
    sampleLumas: [],
  });
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    try {
      await input.getFormat();
    } catch {
      return fail('unreadable-file');
    }
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    const durationS = await input.computeDuration();

    if (kind === 'video' && video) {
      const codec = video.codec;
      const rotation = normaliseRotation(video.rotation);
      // displayWidth/Height from Mediabunny already include rotation; computed
      // here from the coded size too, so the rule is the tested one.
      const size = displaySize(video.codedWidth, video.codedHeight, rotation);
      const stats = await video.computePacketStats(120);
      const info: VideoInfo = {
        kind: 'video',
        durationS,
        codedWidth: video.codedWidth,
        codedHeight: video.codedHeight,
        rotation,
        displayWidth: size.width,
        displayHeight: size.height,
        fps: Number.isFinite(stats.averagePacketRate) ? stats.averagePacketRate : 0,
        codec,
        codecString: await video.getCodecParameterString(),
        hdr: await video.hasHighDynamicRange(),
        hasAudio: audio !== null,
      };
      const decodable = await checkVideoDecodable(await video.getDecoderConfig(), codec, name, browserVideoCheck());
      let sampleLumas: number[] = [];
      if (decodable.ok && sampleFrames) {
        sampleLumas = await sampleVideoLumas(new VideoSampleSink(video), await video.getFirstTimestamp(), durationS);
      }
      return { kind, info, decodable, warnings: qualityWarnings({ info, sizeBytes: file.size, sampleLumas }), sampleLumas };
    }
    if (audio) {
      const info: MediaInfo = { kind: 'audio', durationS, codec: audio.codec, sampleRate: audio.sampleRate, channels: audio.numberOfChannels };
      const decodable = await checkAudioDecodable(await audio.getDecoderConfig(), audio.codec, name, browserAudioCheck());
      return { kind: 'audio', info, decodable, warnings: qualityWarnings({ info, sizeBytes: file.size, sampleLumas: [] }), sampleLumas: [] };
    }
    return fail('no-track');
  } catch {
    return fail('unreadable-file');
  } finally {
    input.dispose();
  }
}

export interface ProbeOptions {
  /** Sample a few frames for the "very dark" warning (default true). */
  sampleFrames?: boolean;
}

/** Reads a file. Never throws for a bad file: the result says what is wrong. */
export async function probeFile(file: Blob, name: string, options: ProbeOptions = {}): Promise<ProbeResult> {
  const kind = mediaKindOf(name, file.type);
  if (kind === null) {
    return { kind: null, info: null, decodable: decodeFailure('unsupported-file-type', null, name), warnings: [], sampleLumas: [] };
  }
  if (kind === 'image') return probeImage(file, name);
  return probeAv(file, name, kind, options.sampleFrames ?? true);
}

/** Cached form: everything except decodability, which depends on the browser. */
interface CachedProbe {
  version: 1;
  kind: MediaKind;
  info: MediaInfo;
  sampleLumas: number[];
}

function isCachedProbe(v: unknown): v is CachedProbe {
  if (typeof v !== 'object' || v === null) return false;
  return 'version' in v && v.version === 1 && 'info' in v && typeof v.info === 'object' && v.info !== null && 'kind' in v && 'sampleLumas' in v && Array.isArray(v.sampleLumas);
}

/** Re-checks decodability of a cached video from its codec string (no file read). */
async function recheckCached(info: MediaInfo, name: string): Promise<Decodability> {
  if (info.kind === 'image') return { ok: true };
  if (info.kind === 'video') {
    if (!info.codecString) return decodeFailure('unknown-codec', info.codec, name);
    return checkVideoDecodable({ codec: info.codecString, codedWidth: info.codedWidth, codedHeight: info.codedHeight }, info.codec, name, browserVideoCheck());
  }
  if (!info.codec) return decodeFailure('unknown-codec', null, name);
  return { ok: true };
}

/**
 * Hash, probe (or read the cached probe) and build a MediaItem. A file that
 * cannot be used still gives an item, with `decodable.ok === false` and a
 * message for the operator.
 */
export async function createMediaItem(file: File, id: string, cache: MediaCache | null): Promise<MediaItem> {
  const hash = await contentHash(file);
  const cached = cache ? await cache.getJson(hash, PROBE_ENTRY) : null;
  let probe: ProbeResult;
  if (isCachedProbe(cached)) {
    probe = {
      kind: cached.kind,
      info: cached.info,
      decodable: await recheckCached(cached.info, file.name),
      warnings: qualityWarnings({ info: cached.info, sizeBytes: file.size, sampleLumas: cached.sampleLumas }),
      sampleLumas: cached.sampleLumas,
    };
  } else {
    probe = await probeFile(file, file.name);
    if (cache && probe.kind && probe.info && probe.decodable.ok) {
      const entry: CachedProbe = { version: 1, kind: probe.kind, info: probe.info, sampleLumas: probe.sampleLumas };
      await cache.putJson(hash, PROBE_ENTRY, entry);
    }
  }
  const kind = probe.kind ?? 'video';
  const item: MediaItem = { id, hash, name: file.name, sizeBytes: file.size, kind, info: probe.info, decodable: probe.decodable, warnings: probe.warnings };
  if (probe.info && probe.info.kind !== 'image') item.trim = defaultTrim({ durationS: probe.info.durationS });
  return item;
}
