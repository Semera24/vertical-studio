// Main-thread export: runs export.worker.ts, keeps the finished chunks, retries
// a failed attempt from the last finished chunk, and muxes the MP4 with
// Mediabunny. The worker does the heavy work, so the page stays responsive.

import { BufferTarget, EncodedAudioPacketSource, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } from 'mediabunny';
import {
  addCounts,
  canReuseChunks,
  EMPTY_COUNTS,
  finishedPrefix,
  isExportReply,
  planChunks,
  type AudioPayload,
  type EncoderConfigInfo,
  type ExportErrorCode,
  type ExportLog,
  type ExportSpec,
  type SerializedPacket,
  type WorkerCounts,
} from './job';
import { frameCount } from '../engine/scene';

export class ExportFailure extends Error {
  constructor(
    readonly code: ExportErrorCode | 'canceled',
    message: string,
    readonly log: Partial<ExportLog> = {},
  ) {
    super(message);
  }
}

export interface ExportOptions {
  signal?: AbortSignal;
  /** 0–1 over the video frames. */
  onProgress?: (fraction: number) => void;
  /** Attempts in all (first try + retries). Default 2. */
  maxAttempts?: number;
  /** Test hook: the first attempt fails at this frame. */
  failFirstAttemptAtFrame?: number;
  /** Time spent mixing audio before the export (for the log). */
  mixMs?: number;
  jobId?: number;
}

export interface ExportResult {
  blob: Blob;
  log: ExportLog;
}

interface AttemptResult {
  ok: boolean;
  code?: ExportErrorCode | 'canceled';
  message?: string;
  counts: WorkerCounts;
  openMediaMs: number;
  audioEncodeMs: number;
  chunkTimes: Array<{ index: number; frames: number; ms: number }>;
}

let nextJobId = 1;

function packet(p: SerializedPacket): EncodedPacket {
  return new EncodedPacket(new Uint8Array(p.data), p.key ? 'key' : 'delta', p.timestamp, p.duration);
}

function videoDecoderConfig(info: EncoderConfigInfo): VideoDecoderConfig {
  const config: VideoDecoderConfig = { codec: info.codec, codedWidth: info.codedWidth ?? 1080, codedHeight: info.codedHeight ?? 1920 };
  if (info.description) config.description = info.description;
  return config;
}

/** Runs one export. Throws ExportFailure with a plain message on failure or cancel. */
export async function runExport(spec: ExportSpec, audio: AudioPayload, options: ExportOptions = {}): Promise<ExportResult> {
  const jobId = options.jobId ?? nextJobId++;
  const start = performance.now();
  const total = frameCount({ fps: spec.fps, durationS: spec.durationS });
  const chunkCount = planChunks(total, spec.chunkFrames).length;
  const maxAttempts = Math.max(1, options.maxAttempts ?? 2);
  const chunks = new Map<number, SerializedPacket[]>();
  let videoConfig: EncoderConfigInfo | null = null;
  let audioPackets: SerializedPacket[] = [];
  let audioConfig: AudioDecoderConfig | null = null;
  let counts = EMPTY_COUNTS;
  let attempts = 0;
  let reusedChunks = 0;
  let openMediaMs = 0;
  let audioEncodeMs = 0;
  const chunkTimes: Array<{ index: number; frames: number; ms: number }> = [];
  const v0 = performance.now();

  while (finishedPrefix(chunks, chunkCount) < chunkCount) {
    if (attempts >= maxAttempts) break;
    attempts++;
    const startChunk = finishedPrefix(chunks, chunkCount);
    if (attempts > 1) reusedChunks = startChunk;
    const result = await runAttempt(jobId, spec, audio, startChunk, attempts === 1 ? options.failFirstAttemptAtFrame : undefined, options, total, {
      onAudio: (packets, config) => {
        audioPackets = packets;
        audioConfig = config;
      },
      onChunk: (index, packets, config) => {
        if (config) {
          if (videoConfig && !canReuseChunks(videoConfig, config)) {
            // The new encoder differs from the one that made the kept chunks: start over.
            for (const k of [...chunks.keys()]) if (k < index) chunks.delete(k);
            reusedChunks = 0;
          }
          videoConfig = config;
        }
        chunks.set(index, packets);
      },
    });
    counts = addCounts(counts, result.counts);
    openMediaMs += result.openMediaMs;
    audioEncodeMs += result.audioEncodeMs;
    chunkTimes.push(...result.chunkTimes);
    if (result.ok) break;
    const partial: Partial<ExportLog> = { jobId, attempts, counts };
    if (result.code === 'canceled') throw new ExportFailure('canceled', 'The export was canceled.', partial);
    // Problems a retry cannot fix.
    if (result.code === 'unsupported' || result.code === 'media' || result.code === 'template') {
      throw new ExportFailure(result.code, result.message ?? 'Export failed.', partial);
    }
    if (attempts >= maxAttempts) throw new ExportFailure('failed', `The export failed after ${attempts} attempts: ${result.message ?? 'unknown error'}`, partial);
  }
  const videoMs = performance.now() - v0;

  const config = videoConfig;
  if (!config) throw new ExportFailure('failed', 'The encoder never reported its configuration.');
  if (!audioConfig) throw new ExportFailure('failed', 'The audio encoder never reported its configuration.');

  // Mux.
  const m0 = performance.now();
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const videoSource = new EncodedVideoPacketSource('avc');
  const audioSource = new EncodedAudioPacketSource('aac');
  output.addVideoTrack(videoSource, { frameRate: spec.fps });
  output.addAudioTrack(audioSource);
  await output.start();
  let first = true;
  for (let i = 0; i < chunkCount; i++) {
    for (const p of chunks.get(i) ?? []) {
      await videoSource.add(packet(p), first ? { decoderConfig: videoDecoderConfig(config) } : undefined);
      first = false;
    }
  }
  for (let i = 0; i < audioPackets.length; i++) {
    const p = audioPackets[i];
    if (p) await audioSource.add(packet(p), i === 0 ? { decoderConfig: audioConfig } : undefined);
  }
  videoSource.close();
  audioSource.close();
  await output.finalize();
  const buffer = target.buffer;
  if (!buffer) throw new ExportFailure('failed', 'The MP4 file is empty.');
  const muxMs = performance.now() - m0;

  const log: ExportLog = {
    jobId,
    templateId: spec.templateId,
    frames: total,
    durationS: spec.durationS,
    attempts,
    reusedChunks,
    mixMs: options.mixMs ?? 0,
    openMediaMs,
    audioEncodeMs,
    videoMs,
    muxMs,
    totalMs: performance.now() - start + (options.mixMs ?? 0),
    chunks: chunkTimes,
    counts,
    outputBytes: buffer.byteLength,
  };
  return { blob: new Blob([buffer], { type: 'video/mp4' }), log };
}

interface AttemptHooks {
  onAudio(packets: SerializedPacket[], config: AudioDecoderConfig | null): void;
  onChunk(index: number, packets: SerializedPacket[], config: EncoderConfigInfo | null): void;
}

function runAttempt(
  jobId: number,
  spec: ExportSpec,
  audio: AudioPayload,
  startChunk: number,
  failAtFrame: number | undefined,
  options: ExportOptions,
  total: number,
  hooks: AttemptHooks,
): Promise<AttemptResult> {
  const worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
  const result: AttemptResult = { ok: false, counts: EMPTY_COUNTS, openMediaMs: 0, audioEncodeMs: 0, chunkTimes: [] };
  return new Promise<AttemptResult>((resolve) => {
    const finish = () => {
      options.signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      resolve(result);
    };
    const onAbort = () => worker.postMessage({ type: 'cancel', jobId });
    if (options.signal?.aborted) {
      result.code = 'canceled';
      finish();
      return;
    }
    options.signal?.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('error', (e) => {
      result.code = 'failed';
      result.message = `The export worker stopped: ${e.message}`;
      finish();
    });
    worker.addEventListener('message', (event: MessageEvent<unknown>) => {
      const msg = event.data;
      if (!isExportReply(msg) || msg.jobId !== jobId) return;
      switch (msg.type) {
        case 'progress':
          options.onProgress?.(total > 0 ? msg.framesDone / total : 1);
          break;
        case 'audio':
          hooks.onAudio(msg.packets, msg.decoderConfig);
          break;
        case 'chunk':
          hooks.onChunk(msg.index, msg.packets, msg.config);
          break;
        case 'done':
          result.ok = true;
          result.counts = msg.counts;
          result.openMediaMs = msg.timings.openMediaMs;
          result.audioEncodeMs = msg.timings.audioEncodeMs;
          result.chunkTimes = msg.timings.chunks;
          finish();
          break;
        case 'canceled':
          result.code = 'canceled';
          result.counts = msg.counts;
          finish();
          break;
        case 'error':
          result.code = msg.code;
          result.message = msg.message;
          result.counts = msg.counts;
          finish();
          break;
      }
    });
    // The audio arrays are copied (not transferred) so a retry can send them again.
    worker.postMessage({ type: 'start', jobId, spec, audio, startChunk, failAtFrame });
  });
}
