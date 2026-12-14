// Export job model (task B5): what the main thread sends the export worker,
// what comes back, how the video is split into chunks, and the timing log.
// Pure: no browser APIs, so it is unit-tested.

import type { CameraMoveId } from '../motion/camera';
import type { Focus } from '../engine/fit';
import type { Manifest } from '../templates/manifest';

export interface ExportMediaInput {
  slotKey: string;
  kind: 'video' | 'image';
  /** The original file (never a proxy). */
  file: Blob;
  name: string;
  /** Seconds skipped at the start of a video clip. */
  trimStartS: number;
  /** End of the used part (seconds from the file start); undefined = to the end. */
  trimEndS?: number;
}

export interface ExportSpec {
  templateId: string;
  text: Record<string, string>;
  focus: Record<string, Focus>;
  /** Ken Burns move per photo slot (Q21). */
  camera?: Record<string, CameraMoveId>;
  /** Draw the showcase watermark on every frame (F16). */
  watermark?: boolean;
  theme: Manifest['theme'];
  transition: Manifest['transition'];
  media: ExportMediaInput[];
  durationS: number;
  fps: number;
  bitrate: number;
  /** Frames per chunk; each chunk starts with a key frame. */
  chunkFrames: number;
}

export interface AudioPayload {
  /** Planar channels at `sampleRate`, as long as the video. */
  channels: Float32Array[];
  sampleRate: number;
}

export interface SerializedPacket {
  data: ArrayBuffer;
  /** Seconds. */
  timestamp: number;
  duration: number;
  key: boolean;
}

export interface EncoderConfigInfo {
  codec: string;
  /** avcC bytes; compared before reusing chunks from an earlier attempt. */
  description: ArrayBuffer | null;
  codedWidth?: number;
  codedHeight?: number;
}

export type ExportRequest =
  | {
      type: 'start';
      jobId: number;
      spec: ExportSpec;
      audio: AudioPayload;
      /** First chunk to encode (chunks before it were finished by an earlier attempt). */
      startChunk: number;
      /** Test hook: throw when this frame is reached, to test retry. */
      failAtFrame?: number;
    }
  | { type: 'cancel'; jobId: number };

export interface WorkerCounts {
  videoFramesOpened: number;
  videoFramesClosed: number;
  audioDataOpened: number;
  audioDataClosed: number;
  /** Decoded samples from source clips. */
  samplesOpened: number;
  samplesClosed: number;
}

export interface WorkerTimings {
  openMediaMs: number;
  audioEncodeMs: number;
  chunks: Array<{ index: number; frames: number; ms: number }>;
}

export type ExportReply =
  | { type: 'progress'; jobId: number; framesDone: number; totalFrames: number }
  | { type: 'audio'; jobId: number; packets: SerializedPacket[]; decoderConfig: AudioDecoderConfig | null }
  | { type: 'chunk'; jobId: number; index: number; packets: SerializedPacket[]; config: EncoderConfigInfo | null }
  | { type: 'done'; jobId: number; counts: WorkerCounts; timings: WorkerTimings; videoConfig: EncoderConfigInfo | null }
  | { type: 'canceled'; jobId: number; counts: WorkerCounts }
  | { type: 'error'; jobId: number; code: ExportErrorCode; message: string; counts: WorkerCounts };

export type ExportErrorCode = 'unsupported' | 'media' | 'template' | 'failed';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function isExportReply(v: unknown): v is ExportReply {
  if (!isRecord(v) || typeof v.jobId !== 'number') return false;
  switch (v.type) {
    case 'progress':
      return typeof v.framesDone === 'number' && typeof v.totalFrames === 'number';
    case 'audio':
      return Array.isArray(v.packets);
    case 'chunk':
      return typeof v.index === 'number' && Array.isArray(v.packets);
    case 'done':
    case 'canceled':
      return isRecord(v.counts);
    case 'error':
      return typeof v.message === 'string' && typeof v.code === 'string';
    default:
      return false;
  }
}

export function isExportRequest(v: unknown): v is ExportRequest {
  if (!isRecord(v) || typeof v.jobId !== 'number') return false;
  if (v.type === 'cancel') return true;
  return v.type === 'start' && isRecord(v.spec) && isRecord(v.audio) && typeof v.startChunk === 'number';
}

export interface Chunk {
  index: number;
  firstFrame: number;
  frames: number;
}

/** Splits `totalFrames` into chunks of `chunkFrames` (the last may be shorter). */
export function planChunks(totalFrames: number, chunkFrames: number): Chunk[] {
  if (!(chunkFrames >= 1) || !Number.isInteger(chunkFrames)) throw new Error('chunkFrames must be a whole number of at least 1');
  const out: Chunk[] = [];
  for (let first = 0, index = 0; first < totalFrames; first += chunkFrames, index++) {
    out.push({ index, firstFrame: first, frames: Math.min(chunkFrames, totalFrames - first) });
  }
  return out;
}

function sameBytes(a: ArrayBuffer | null, b: ArrayBuffer | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/**
 * Chunks from an earlier attempt can be kept only if the new encoder produced
 * exactly the same configuration (same codec string and avcC bytes). Otherwise
 * the stream would mix two parameter sets under one track header, so the
 * export restarts from the first chunk.
 */
export function canReuseChunks(previous: EncoderConfigInfo | null, next: EncoderConfigInfo | null): boolean {
  if (!previous || !next) return false;
  return previous.codec === next.codec && sameBytes(previous.description, next.description);
}

/** Packets of finished chunks, in chunk order; stops at the first missing chunk. */
export function finishedPrefix(chunks: ReadonlyMap<number, SerializedPacket[]>, total: number): number {
  let n = 0;
  while (n < total && chunks.has(n)) n++;
  return n;
}

export const EMPTY_COUNTS: WorkerCounts = {
  videoFramesOpened: 0,
  videoFramesClosed: 0,
  audioDataOpened: 0,
  audioDataClosed: 0,
  samplesOpened: 0,
  samplesClosed: 0,
};

export function addCounts(a: WorkerCounts, b: WorkerCounts): WorkerCounts {
  return {
    videoFramesOpened: a.videoFramesOpened + b.videoFramesOpened,
    videoFramesClosed: a.videoFramesClosed + b.videoFramesClosed,
    audioDataOpened: a.audioDataOpened + b.audioDataOpened,
    audioDataClosed: a.audioDataClosed + b.audioDataClosed,
    samplesOpened: a.samplesOpened + b.samplesOpened,
    samplesClosed: a.samplesClosed + b.samplesClosed,
  };
}

export function allClosed(c: WorkerCounts): boolean {
  return c.videoFramesOpened === c.videoFramesClosed && c.audioDataOpened === c.audioDataClosed && c.samplesOpened === c.samplesClosed;
}

export interface ExportLog {
  jobId: number;
  templateId: string;
  frames: number;
  durationS: number;
  attempts: number;
  /** Chunks reused from an earlier attempt. */
  reusedChunks: number;
  mixMs: number;
  openMediaMs: number;
  audioEncodeMs: number;
  videoMs: number;
  muxMs: number;
  totalMs: number;
  chunks: Array<{ index: number; frames: number; ms: number }>;
  counts: WorkerCounts;
  outputBytes: number;
}

/** Plain text for the per-export timing log. */
export function formatExportLog(log: ExportLog): string {
  const fps = log.videoMs > 0 ? (log.frames * 1000) / log.videoMs : 0;
  const lines = [
    `Export #${log.jobId} (${log.templateId}): ${log.frames} frames, ${log.durationS} s`,
    `Total ${(log.totalMs / 1000).toFixed(2)} s; ${(log.outputBytes / 1e6).toFixed(2)} MB`,
    `  audio mix ${log.mixMs.toFixed(0)} ms, open media ${log.openMediaMs.toFixed(0)} ms, audio encode ${log.audioEncodeMs.toFixed(0)} ms`,
    `  video ${log.videoMs.toFixed(0)} ms (${fps.toFixed(1)} frames/s), mux ${log.muxMs.toFixed(0)} ms`,
    `  attempts ${log.attempts}, chunks reused ${log.reusedChunks}`,
    `  VideoFrames ${log.counts.videoFramesClosed}/${log.counts.videoFramesOpened} closed, AudioData ${log.counts.audioDataClosed}/${log.counts.audioDataOpened} closed, decoded samples ${log.counts.samplesClosed}/${log.counts.samplesOpened} closed`,
  ];
  for (const c of log.chunks) lines.push(`  chunk ${c.index}: ${c.frames} frames in ${c.ms.toFixed(0)} ms`);
  return lines.join('\n');
}
