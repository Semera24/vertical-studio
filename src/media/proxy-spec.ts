// Proxies (task B4, part 2): a smaller H.264 copy of a big clip, used for
// preview only. Export always reads the original. Pure rules; the worker is in
// proxy.worker.ts and the main-thread side in proxy-client.ts.
//
// CHOICE (docs/questions.md, "Proxy size"): proxies fit inside 720x1280 (or
// 1280x720 for landscape) with a key frame every 0.25 s, so a seek decodes at
// most 7 frames. The S2 notes suggested 540x960 to 1080x1920; 720p is the
// middle. Rotation is baked into the pixels, so a proxy always has rotation 0.

import type { MediaItem } from './model';
import { CURRENT_PROXY_POLICY, previewUsesProxy, type ProxyPolicy } from './proxy-policy';

export interface ProxySpec {
  /** Longest side of the box the proxy fits in. */
  longSide: number;
  /** Shortest side of the box. */
  shortSide: number;
  keyFrameIntervalS: number;
  bitrate: number;
}

export const PROXY_SPEC: ProxySpec = { longSide: 1280, shortSide: 720, keyFrameIntervalS: 0.25, bitrate: 4_000_000 };

export interface ProxySettings {
  /** The user's setting. Only matters while proxies are optional (Q13). Default off. */
  enabled: boolean;
}

export const DEFAULT_PROXY_SETTINGS: ProxySettings = { enabled: false };

function even(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

/** Proxy size for a clip shown at displayW x displayH: same shape, inside the box, even numbers. Never larger than the source. */
export function proxySize(displayW: number, displayH: number, spec: ProxySpec = PROXY_SPEC): { width: number; height: number } {
  const portrait = displayH >= displayW;
  const boxW = portrait ? spec.shortSide : spec.longSide;
  const boxH = portrait ? spec.longSide : spec.shortSide;
  const scale = Math.min(1, boxW / displayW, boxH / displayH);
  return { width: even(displayW * scale), height: even(displayH * scale) };
}

/** Cache entry name; it contains the size, so changing PROXY_SPEC makes new entries instead of reusing old ones. */
export function proxyEntryName(displayW: number, displayH: number, spec: ProxySpec = PROXY_SPEC): string {
  const { width, height } = proxySize(displayW, displayH, spec);
  return `proxy-${width}x${height}-k${Math.round(spec.keyFrameIntervalS * 1000)}.mp4`;
}

export type Purpose = 'preview' | 'export';

export type SourceChoice = { use: 'original' } | { use: 'proxy'; entry: string };

/**
 * The one place that decides whether a clip is read from its proxy or its
 * original. Export always uses the original. Preview uses a proxy only for
 * videos above 1080p, when proxies are mandatory or the setting is on.
 */
export function chooseSource(item: MediaItem, purpose: Purpose, settings: ProxySettings = DEFAULT_PROXY_SETTINGS, policy: ProxyPolicy = CURRENT_PROXY_POLICY): SourceChoice {
  if (purpose === 'export') return { use: 'original' };
  const info = item.info;
  if (!info || info.kind !== 'video' || !item.decodable.ok) return { use: 'original' };
  if (!previewUsesProxy(policy, info.displayWidth, info.displayHeight, settings.enabled)) return { use: 'original' };
  return { use: 'proxy', entry: proxyEntryName(info.displayWidth, info.displayHeight) };
}

// Messages between proxy-client.ts and proxy.worker.ts.
export type ProxyRequest =
  | { type: 'start'; jobId: number; file: Blob; width: number; height: number; keyFrameIntervalS: number; bitrate: number }
  | { type: 'cancel'; jobId: number };

export type ProxyReply =
  | { type: 'progress'; jobId: number; progress: number }
  | { type: 'done'; jobId: number; data: ArrayBuffer; ms: number }
  | { type: 'canceled'; jobId: number }
  | { type: 'error'; jobId: number; message: string };

function hasType(v: unknown): v is { type: unknown; jobId: unknown } {
  return typeof v === 'object' && v !== null && 'type' in v && 'jobId' in v;
}

export function isProxyReply(v: unknown): v is ProxyReply {
  if (!hasType(v) || typeof v.jobId !== 'number') return false;
  switch (v.type) {
    case 'progress':
      return 'progress' in v && typeof v.progress === 'number';
    case 'done':
      return 'data' in v && v.data instanceof ArrayBuffer;
    case 'canceled':
      return true;
    case 'error':
      return 'message' in v && typeof v.message === 'string';
    default:
      return false;
  }
}

export function isProxyRequest(v: unknown): v is ProxyRequest {
  if (!hasType(v) || typeof v.jobId !== 'number') return false;
  if (v.type === 'cancel') return true;
  return v.type === 'start' && 'file' in v && v.file instanceof Blob && 'width' in v && typeof v.width === 'number' && 'height' in v && typeof v.height === 'number';
}
