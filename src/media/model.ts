// Media model: what the app knows about a file the operator added (task B4,
// part 1). Pure: no browser APIs here, so every rule is unit-tested. The
// browser side (src/media/probe.ts) fills these types in.
//
// Not the same as the project file's MediaItem (src/project/schema.ts), which
// is only what is saved in project.json. `toProjectMediaItem` converts.

import type { MediaItem as ProjectMediaItem } from '../project/schema';
import type { Trim } from './trim';

export type MediaKind = 'video' | 'image' | 'audio';
export type Rotation = 0 | 90 | 180 | 270;

export interface VideoInfo {
  kind: 'video';
  durationS: number;
  /** Pixel size as stored in the file. */
  codedWidth: number;
  codedHeight: number;
  /** Clockwise rotation the player must apply (phones store portrait as landscape + 90). */
  rotation: Rotation;
  /** Size as the viewer sees it, after rotation. Always use these for layout. */
  displayWidth: number;
  displayHeight: number;
  /** Average frames per second (packet rate). */
  fps: number;
  /** Short codec name, e.g. "avc", "hevc", "vp9"; null if unknown. */
  codec: string | null;
  /** Full codec string, e.g. "avc1.640033"; null if unknown. */
  codecString: string | null;
  hdr: boolean;
  hasAudio: boolean;
}

export interface ImageInfo {
  kind: 'image';
  /** Size after the EXIF orientation is applied. */
  displayWidth: number;
  displayHeight: number;
}

export interface AudioInfo {
  kind: 'audio';
  durationS: number;
  codec: string | null;
  sampleRate: number;
  channels: number;
}

export type MediaInfo = VideoInfo | ImageInfo | AudioInfo;

export type DecodeFailureReason =
  | 'no-webcodecs'
  | 'unreadable-file'
  | 'no-track'
  | 'unknown-codec'
  | 'unsupported-codec'
  | 'unsupported-file-type';

export type Decodability = { ok: true } | { ok: false; reason: DecodeFailureReason; message: string };

export type QualityWarningCode = 'horizontal' | 'too-short' | 'very-dark' | 'very-large';

export interface QualityWarning {
  code: QualityWarningCode;
  message: string;
}

export interface MediaItem {
  id: string;
  /** Content hash (src/media/hash.ts): the cache key. */
  hash: string;
  name: string;
  sizeBytes: number;
  kind: MediaKind;
  /** null when the file could not be read at all. */
  info: MediaInfo | null;
  decodable: Decodability;
  warnings: QualityWarning[];
  /** Video and audio only. */
  trim?: Trim;
}

export function displaySize(codedWidth: number, codedHeight: number, rotation: Rotation): { width: number; height: number } {
  return rotation === 90 || rotation === 270 ? { width: codedHeight, height: codedWidth } : { width: codedWidth, height: codedHeight };
}

export function normaliseRotation(degrees: number): Rotation {
  const r = (((Math.round(degrees / 90) * 90) % 360) + 360) % 360;
  return r === 90 ? 90 : r === 180 ? 180 : r === 270 ? 270 : 0;
}

/** Kind from the MIME type, falling back to the file extension. */
export function mediaKindOf(name: string, mimeType: string): MediaKind | null {
  const top = mimeType.split('/')[0];
  if (top === 'video' || top === 'image' || top === 'audio') return top;
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (['mp4', 'mov', 'm4v', 'webm', 'mkv'].includes(ext)) return 'video';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'].includes(ext)) return 'image';
  if (['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'flac'].includes(ext)) return 'audio';
  return null;
}

const CODEC_NAMES: Record<string, string> = {
  avc: 'H.264',
  hevc: 'HEVC (H.265)',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
  aac: 'AAC',
  opus: 'Opus',
  mp3: 'MP3',
};

export function codecLabel(codec: string | null): string {
  if (codec === null) return 'an unknown format';
  return CODEC_NAMES[codec] ?? codec;
}

/** Plain-language message for a file that cannot be used. Never empty. */
export function decodeFailureMessage(reason: DecodeFailureReason, codec: string | null, name: string): string {
  switch (reason) {
    case 'no-webcodecs':
      return `This browser cannot decode video (WebCodecs is missing). Open the app in a current Chrome or Edge.`;
    case 'unreadable-file':
      return `"${name}" could not be read as a video, photo or sound file. It may be damaged or in a format the app does not know. Try exporting it again from the phone.`;
    case 'no-track':
      return `"${name}" has no picture or sound in it.`;
    case 'unknown-codec':
      return `"${name}" uses a format the app does not recognise. Convert it to MP4 (H.264), for example with HandBrake, then add it again.`;
    case 'unsupported-file-type':
      return `"${name}" is not a video, photo or sound file.`;
    case 'unsupported-codec':
      if (codec === 'hevc') {
        return `"${name}" is ${codecLabel(codec)}, which this browser cannot play on this computer. Convert it to MP4 (H.264), for example with HandBrake, then add it again. On an iPhone, Settings › Camera › Formats › "Most Compatible" records H.264 from now on.`;
      }
      return `"${name}" is ${codecLabel(codec)}, which this browser cannot play on this computer. Convert it to MP4 (H.264), for example with HandBrake, then add it again.`;
  }
}

export function decodeFailure(reason: DecodeFailureReason, codec: string | null, name: string): Decodability {
  return { ok: false, reason, message: decodeFailureMessage(reason, codec, name) };
}

/** Rec. 709 luma (0–1) averaged over RGBA pixels. */
export function meanLuma(rgba: ArrayLike<number>): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    sum += 0.2126 * (rgba[i] ?? 0) + 0.7152 * (rgba[i + 1] ?? 0) + 0.0722 * (rgba[i + 2] ?? 0);
    count++;
  }
  return count === 0 ? 0 : sum / count / 255;
}

// Warning thresholds. My choices (docs/questions.md, "Media quality warnings"):
export const WARN = {
  /** Shorter than this is "too short". */
  minDurationS: 1,
  /** Average luma of the sampled frames below this is "very dark" (about 38 of 255). */
  darkLuma: 0.15,
  /** A file bigger than this is "very large". */
  maxBytes: 2 * 1024 ** 3,
  /** More pixels than 4K UHD is "very large". */
  maxPixels: 3840 * 2160,
} as const;

export interface WarningInput {
  info: MediaInfo;
  sizeBytes: number;
  /** Luma (0–1) of a few sampled frames; empty if not sampled. */
  sampleLumas: readonly number[];
}

export function qualityWarnings({ info, sizeBytes, sampleLumas }: WarningInput): QualityWarning[] {
  const out: QualityWarning[] = [];
  if (info.kind !== 'audio' && info.displayWidth > info.displayHeight) {
    out.push({ code: 'horizontal', message: 'This is a horizontal (landscape) picture. It will be cropped to fit the tall frame; set the focus point, or use the blurred-background mode.' });
  }
  if (info.kind !== 'image' && info.durationS < WARN.minDurationS) {
    out.push({ code: 'too-short', message: `This clip is shorter than ${WARN.minDurationS} second, so it will flash past.` });
  }
  if (info.kind !== 'audio' && sampleLumas.length > 0) {
    const avg = sampleLumas.reduce((a, b) => a + b, 0) / sampleLumas.length;
    if (avg < WARN.darkLuma) out.push({ code: 'very-dark', message: 'This looks very dark. It may be hard to see on a phone.' });
  }
  const pixels = info.kind === 'audio' ? 0 : info.displayWidth * info.displayHeight;
  if (sizeBytes > WARN.maxBytes || pixels > WARN.maxPixels) {
    out.push({ code: 'very-large', message: 'This file is very large. Loading and exporting will be slow; a shorter or lower-resolution copy works better.' });
  }
  return out;
}

/** The part of a MediaItem saved in project.json. */
export function toProjectMediaItem(item: MediaItem, path: string): ProjectMediaItem {
  const out: ProjectMediaItem = { id: item.id, path, kind: item.kind, originalName: item.name };
  const info = item.info;
  if (info && info.kind !== 'image' && info.durationS > 0) out.durationS = info.durationS;
  if (info && info.kind !== 'audio') {
    out.width = info.displayWidth;
    out.height = info.displayHeight;
  }
  return out;
}
