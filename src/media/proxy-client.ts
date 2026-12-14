// Main-thread side of proxy generation: runs proxy.worker.ts, reports progress,
// cancels on an AbortSignal, and stores the result in the media cache.

import type { MediaCache } from './cache';
import type { MediaItem } from './model';
import { chooseSource, isProxyReply, PROXY_SPEC, proxyEntryName, proxySize, type ProxySettings, type ProxySpec, type Purpose } from './proxy-spec';

export type ProxyResult =
  | { ok: true; entry: string; bytes: number; ms: number; reused: boolean }
  | { ok: false; canceled: true }
  | { ok: false; canceled: false; message: string };

export interface ProxyOptions {
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
  spec?: ProxySpec;
}

let nextJobId = 1;

/** Makes (or reuses) the proxy of a video item and stores it in the cache. */
export async function generateProxy(item: MediaItem, file: Blob, cache: MediaCache, options: ProxyOptions = {}): Promise<ProxyResult> {
  const info = item.info;
  if (!info || info.kind !== 'video') return { ok: false, canceled: false, message: 'Only video clips get proxies.' };
  if (!item.decodable.ok) return { ok: false, canceled: false, message: item.decodable.message };
  const spec = options.spec ?? PROXY_SPEC;
  const entry = proxyEntryName(info.displayWidth, info.displayHeight, spec);
  const existing = await cache.get(item.hash, entry);
  if (existing && existing.size > 0) return { ok: true, entry, bytes: existing.size, ms: 0, reused: true };
  if (options.signal?.aborted) return { ok: false, canceled: true };

  const { width, height } = proxySize(info.displayWidth, info.displayHeight, spec);
  const jobId = nextJobId++;
  const worker = new Worker(new URL('./proxy.worker.ts', import.meta.url), { type: 'module' });
  try {
    const result = await new Promise<ProxyResult | { data: ArrayBuffer; ms: number }>((resolve) => {
      const onAbort = () => worker.postMessage({ type: 'cancel', jobId });
      options.signal?.addEventListener('abort', onAbort, { once: true });
      worker.addEventListener('error', (e) => resolve({ ok: false, canceled: false, message: `Proxy worker failed: ${e.message}` }));
      worker.addEventListener('message', (event: MessageEvent<unknown>) => {
        const msg = event.data;
        if (!isProxyReply(msg) || msg.jobId !== jobId) return;
        if (msg.type === 'progress') options.onProgress?.(msg.progress);
        else if (msg.type === 'done') resolve({ data: msg.data, ms: msg.ms });
        else if (msg.type === 'canceled') resolve({ ok: false, canceled: true });
        else resolve({ ok: false, canceled: false, message: msg.message });
        if (msg.type !== 'progress') options.signal?.removeEventListener('abort', onAbort);
      });
      worker.postMessage({ type: 'start', jobId, file, width, height, keyFrameIntervalS: spec.keyFrameIntervalS, bitrate: spec.bitrate });
    });
    if ('ok' in result) return result;
    await cache.put(item.hash, entry, new Blob([result.data], { type: 'video/mp4' }));
    return { ok: true, entry, bytes: result.data.byteLength, ms: result.ms, reused: false };
  } finally {
    worker.terminate();
  }
}

export interface ResolvedSource {
  blob: Blob;
  usedProxy: boolean;
  /** Why the original was used even though a proxy was wanted (missing proxy). */
  note?: string;
}

/**
 * The blob to decode for a clip: the proxy for preview when chooseSource says so
 * and it exists, otherwise the original. Export always gets the original.
 */
export async function resolveMediaSource(item: MediaItem, original: Blob, purpose: Purpose, settings: ProxySettings, cache: MediaCache | null): Promise<ResolvedSource> {
  const choice = chooseSource(item, purpose, settings);
  if (choice.use === 'original') return { blob: original, usedProxy: false };
  const proxy = cache ? await cache.get(item.hash, choice.entry) : null;
  if (proxy && proxy.size > 0) return { blob: proxy, usedProxy: true };
  return { blob: original, usedProxy: false, note: 'The proxy is not ready yet; previewing the original.' };
}
