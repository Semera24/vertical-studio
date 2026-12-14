// Export worker (task B5): renders the template with the scene runner on an
// OffscreenCanvas, encodes H.264 video and AAC audio with WebCodecs, and sends
// the packets back chunk by chunk. The main thread muxes the MP4 (so finished
// chunks survive a worker failure and can be reused on retry).

import { drawWatermark } from '../engine/watermark';
import { NullContext } from '../engine/null-context';
import { createRunner } from '../engine/scene';
import { loadFonts } from '../app/fonts';
import { loadRegistry } from '../templates/registry';
import type { MediaHandle, TemplateInputs } from '../templates/types';
import { AAC_CONFIG, encodeAudioChannels, probeAudioConfig, type AudioDataCounter } from './audio-encode';
import { newFrameCounts, openImageHandle, openVideoHandle, recordingHandle, type FrameCounts, type PreparedHandle } from './frame-sources';
import {
  isExportRequest,
  planChunks,
  type AudioPayload,
  type EncoderConfigInfo,
  type ExportErrorCode,
  type ExportReply,
  type ExportSpec,
  type SerializedPacket,
  type WorkerCounts,
  type WorkerTimings,
} from './job';
import { frameDurationUs, frameTimestampUs } from './timing';
import { pickH264Config } from './video-encode';

class ExportError extends Error {
  constructor(
    readonly code: ExportErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const canceledJobs = new Set<number>();

function post(msg: ExportReply, transfer: Transferable[] = []): void {
  self.postMessage(msg, { transfer });
}

function counts(frames: FrameCounts, audio: AudioDataCounter, encoded: { opened: number; closed: number }): WorkerCounts {
  return {
    videoFramesOpened: frames.videoFramesOpened + encoded.opened,
    videoFramesClosed: frames.videoFramesClosed + encoded.closed,
    audioDataOpened: audio.opened,
    audioDataClosed: audio.closed,
    samplesOpened: frames.samplesOpened,
    samplesClosed: frames.samplesClosed,
  };
}

function serialize(chunk: EncodedVideoChunk | EncodedAudioChunk): SerializedPacket {
  const data = new ArrayBuffer(chunk.byteLength);
  chunk.copyTo(data);
  return { data, timestamp: chunk.timestamp / 1e6, duration: (chunk.duration ?? 0) / 1e6, key: chunk.type === 'key' };
}

function configInfo(config: VideoDecoderConfig): EncoderConfigInfo {
  let description: ArrayBuffer | null = null;
  const d = config.description;
  if (d) {
    const bytes = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
    description = bytes.slice().buffer;
  }
  return { codec: config.codec, description, codedWidth: config.codedWidth, codedHeight: config.codedHeight };
}

async function run(jobId: number, spec: ExportSpec, audio: AudioPayload, startChunk: number, failAtFrame: number | undefined): Promise<void> {
  const frameCounts = newFrameCounts();
  const audioCounter: AudioDataCounter = { opened: 0, closed: 0 };
  const encodedFrames = { opened: 0, closed: 0 };
  const handles: PreparedHandle[] = [];
  const timings: WorkerTimings = { openMediaMs: 0, audioEncodeMs: 0, chunks: [] };
  let encoder: VideoEncoder | null = null;
  const currentCounts = () => counts(frameCounts, audioCounter, encodedFrames);
  try {
    // 1. Can this browser encode what we need? Say so clearly if not.
    const videoConfig = await pickH264Config(1080, 1920, spec.fps, spec.bitrate);
    if (!videoConfig) throw new ExportError('unsupported', 'This browser cannot encode H.264 video at 1080x1920, so it cannot export. Use a current Chrome or Edge on a computer with video encoding support.');
    if ((await probeAudioConfig(AAC_CONFIG)) !== true) throw new ExportError('unsupported', 'This browser cannot encode AAC audio, so it cannot export. Use a current Chrome or Edge.');

    // 2. Template, fonts and media.
    const entry = loadRegistry().templates.get(spec.templateId);
    if (!entry) throw new ExportError('template', `Template "${spec.templateId}" was not found.`);
    await loadFonts();
    const t0 = performance.now();
    const media: Record<string, MediaHandle> = {};
    const probeMedia: Record<string, MediaHandle> = {};
    const prepared = new Map<string, PreparedHandle>();
    const requests = new Map<string, number>();
    for (const m of spec.media) {
      try {
        const h = m.kind === 'video' ? await openVideoHandle(m.file, m.trimStartS, frameCounts, m.trimEndS) : await openImageHandle(m.file);
        handles.push(h);
        prepared.set(m.slotKey, h);
        media[m.slotKey] = h;
        probeMedia[m.slotKey] = recordingHandle(h, m.slotKey, requests);
      } catch (error) {
        throw new ExportError('media', `"${m.name}" could not be read for export: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    timings.openMediaMs = performance.now() - t0;
    const base = { text: spec.text, focus: spec.focus, theme: spec.theme, transition: spec.transition, ...(spec.camera ? { camera: spec.camera } : {}) };
    const inputs: TemplateInputs = { ...base, media };
    const probeInputs: TemplateInputs = { ...base, media: probeMedia };

    // 3. Audio (always re-encoded: it is quick and keeps retries simple).
    const a0 = performance.now();
    const encodedAudio = await encodeAudioChannels(audio.channels, audio.sampleRate, AAC_CONFIG, audioCounter);
    timings.audioEncodeMs = performance.now() - a0;
    const audioPackets = encodedAudio.packets.map((p) => ({ data: p.data.slice().buffer, timestamp: p.timestamp, duration: p.duration, key: p.type === 'key' }));
    post({ type: 'audio', jobId, packets: audioPackets, decoderConfig: encodedAudio.firstMeta?.decoderConfig ?? null }, audioPackets.map((p) => p.data));

    // 4. Video, chunk by chunk.
    const runner = createRunner(entry.scene, inputs, { fps: spec.fps, durationS: spec.durationS });
    const chunks = planChunks(runner.frameCount, spec.chunkFrames);
    const canvas = new OffscreenCanvas(1080, 1920);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ExportError('failed', 'Could not create a drawing surface in the export worker.');
    const nullCtx = new NullContext();

    let chunkPackets: SerializedPacket[] = [];
    let decoderConfig: VideoDecoderConfig | null = null;
    let encoderError: unknown = null;
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        chunkPackets.push(serialize(chunk));
        if (!decoderConfig && meta?.decoderConfig) decoderConfig = meta.decoderConfig;
      },
      error: (e) => {
        encoderError = e;
      },
    });
    encoder.configure(videoConfig);
    let sentConfig = false;
    let done = chunks.slice(0, startChunk).reduce((n, c) => n + c.frames, 0);

    for (const chunk of chunks.slice(startChunk)) {
      const c0 = performance.now();
      for (let i = chunk.firstFrame; i < chunk.firstFrame + chunk.frames; i++) {
        if (canceledJobs.has(jobId)) throw new ExportError('failed', 'canceled');
        if (encoderError) throw encoderError;
        if (failAtFrame !== undefined && i === failAtFrame) throw new ExportError('failed', `Test failure at frame ${i}`);
        while (encoder.encodeQueueSize > 4) {
          await new Promise<void>((resolve) => encoder?.addEventListener('dequeue', () => resolve(), { once: true }));
        }
        const t = runner.timeAt(i);
        // Pass 1: which media frames does this frame need? Pass 2: draw for real.
        requests.clear();
        entry.scene.render(nullCtx, t, probeInputs);
        for (const [key, localT] of requests) await prepared.get(key)?.prepare(localT);
        ctx.save();
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 1080, 1920);
        ctx.restore();
        runner.draw(ctx, i);
        if (spec.watermark) drawWatermark(ctx);
        const frame = new VideoFrame(canvas, { timestamp: frameTimestampUs(i, spec.fps), duration: frameDurationUs(i, spec.fps) });
        encodedFrames.opened++;
        try {
          encoder.encode(frame, { keyFrame: i === chunk.firstFrame });
        } finally {
          frame.close();
          encodedFrames.closed++;
        }
        done++;
        if (i % 5 === 0) post({ type: 'progress', jobId, framesDone: done, totalFrames: runner.frameCount });
      }
      await encoder.flush();
      if (encoderError) throw encoderError;
      const packets = chunkPackets;
      chunkPackets = [];
      const info: EncoderConfigInfo | null = !sentConfig && decoderConfig ? configInfo(decoderConfig) : null;
      if (info) sentConfig = true;
      post({ type: 'chunk', jobId, index: chunk.index, packets, config: info }, packets.map((p) => p.data));
      timings.chunks.push({ index: chunk.index, frames: chunk.frames, ms: performance.now() - c0 });
    }
    post({ type: 'progress', jobId, framesDone: done, totalFrames: runner.frameCount });
    encoder.close();
    encoder = null;
    for (const h of handles.splice(0)) h.close();
    post({ type: 'done', jobId, counts: currentCounts(), timings, videoConfig: decoderConfig ? configInfo(decoderConfig) : null });
  } catch (error) {
    if (encoder && encoder.state !== 'closed') encoder.close();
    for (const h of handles.splice(0)) h.close();
    if (canceledJobs.has(jobId)) {
      post({ type: 'canceled', jobId, counts: currentCounts() });
    } else {
      const code: ExportErrorCode = error instanceof ExportError ? error.code : 'failed';
      post({ type: 'error', jobId, code, message: error instanceof Error ? error.message : String(error), counts: currentCounts() });
    }
  } finally {
    canceledJobs.delete(jobId);
  }
}

self.addEventListener('message', (event: MessageEvent<unknown>) => {
  const msg = event.data;
  if (!isExportRequest(msg)) return;
  if (msg.type === 'cancel') {
    canceledJobs.add(msg.jobId);
    return;
  }
  void run(msg.jobId, msg.spec, msg.audio, msg.startChunk, msg.failAtFrame);
});
