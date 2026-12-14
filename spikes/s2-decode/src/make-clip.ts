// Makes a synthetic test clip in the browser (no ffmpeg needed): a detailed moving
// pattern with the frame number burned in, so a wrong frame is visible at a glance.
// It is a stand-in for phone footage, not a replacement: real phone clips (HEVC,
// variable frame rate, HDR) must still be tested by hand.

import { BufferTarget, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } from 'mediabunny';
import type { Rotation } from './util';

export interface ClipSpec {
  label: string;
  width: number;
  height: number;
  /** Container rotation. Phones store portrait video as landscape pixels + 90°. */
  rotation: Rotation;
  seconds: number;
  fps: number;
  bitrate: number;
  /** H.264 High profile string with a level that fits the size. */
  codec: string;
  keyFrameEverySeconds: number;
}

export const CLIP_4K: ClipSpec = {
  label: '4K portrait (3840x2160 stored, rotated 90°), 60 s, H.264',
  width: 3840,
  height: 2160,
  rotation: 90,
  seconds: 60,
  fps: 30,
  bitrate: 40_000_000,
  codec: 'avc1.640033', // High, level 5.1
  keyFrameEverySeconds: 1,
};

export const CLIP_1080P: ClipSpec = {
  label: '1080p landscape (1920x1080), 60 s, H.264',
  width: 1920,
  height: 1080,
  rotation: 0,
  seconds: 60,
  fps: 30,
  bitrate: 12_000_000,
  codec: 'avc1.640028', // High, level 4.0
  keyFrameEverySeconds: 1,
};

/** Seeded noise tile so the clip has real detail (and a realistic bitrate) but stays deterministic. */
function makeNoiseTile(size: number): OffscreenCanvas {
  const tile = new OffscreenCanvas(size, size);
  const ctx = tile.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  const img = ctx.createImageData(size, size);
  let a = 987654321;
  for (let i = 0; i < img.data.length; i += 4) {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    const v = a >>> 24;
    img.data[i] = v;
    img.data[i + 1] = (v * 3) & 255;
    img.data[i + 2] = 255 - v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tile;
}

function drawTestFrame(ctx: OffscreenCanvasRenderingContext2D, spec: ClipSpec, frame: number, tile: OffscreenCanvas): void {
  const { width: w, height: h } = spec;
  const t = frame / spec.fps;
  const off = (frame * 7) % tile.width;
  for (let y = -tile.height; y < h; y += tile.height) {
    for (let x = -tile.width; x < w; x += tile.width) ctx.drawImage(tile, x + off, y + off / 2);
  }
  // A ball that crosses the frame, to make motion obvious when scrubbing.
  const bx = ((t * 0.15) % 1) * w;
  ctx.fillStyle = '#ffcc00';
  ctx.beginPath();
  ctx.arc(bx, h * 0.3, h * 0.08, 0, Math.PI * 2);
  ctx.fill();
  // Burned-in frame number and time, upright when the rotation is applied.
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-spec.rotation * Math.PI) / 180);
  const size = Math.min(w, h) * 0.12;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(-size * 3.2, -size * 1.1, size * 6.4, size * 2.2);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  ctx.fillText(`frame ${frame}`, 0, -size * 0.45);
  ctx.font = `${size * 0.6}px system-ui, sans-serif`;
  ctx.fillText(`${t.toFixed(3)} s`, 0, size * 0.55);
  ctx.restore();
}

export async function makeTestClip(spec: ClipSpec, onProgress: (done: number, total: number) => void): Promise<File> {
  const config: VideoEncoderConfig = {
    codec: spec.codec,
    width: spec.width,
    height: spec.height,
    bitrate: spec.bitrate,
    framerate: spec.fps,
    latencyMode: 'quality',
    avc: { format: 'avc' },
  };
  const support = await VideoEncoder.isConfigSupported(config);
  if (support.supported !== true) throw new Error(`This browser cannot encode ${spec.codec} at ${spec.width}x${spec.height}.`);

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new EncodedVideoPacketSource('avc');
  output.addVideoTrack(source, { frameRate: spec.fps, rotation: spec.rotation });
  await output.start();

  let chain: Promise<void> = Promise.resolve();
  let sentConfig = false;
  let encoderError: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const packet = EncodedPacket.fromEncodedChunk(chunk);
      const m = !sentConfig && meta?.decoderConfig ? meta : undefined;
      if (m) sentConfig = true;
      chain = chain.then(() => source.add(packet, m));
    },
    error: (e) => {
      encoderError = e;
    },
  });

  const canvas = new OffscreenCanvas(spec.width, spec.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  const tile = makeNoiseTile(512);
  const total = spec.seconds * spec.fps;
  const keyEvery = spec.keyFrameEverySeconds * spec.fps;
  try {
    encoder.configure(config);
    for (let i = 0; i < total; i++) {
      if (encoderError) throw encoderError;
      while (encoder.encodeQueueSize > 4) {
        await new Promise<void>((r) => encoder.addEventListener('dequeue', () => r(), { once: true }));
      }
      drawTestFrame(ctx, spec, i, tile);
      const ts = Math.round((i * 1_000_000) / spec.fps);
      const next = Math.round(((i + 1) * 1_000_000) / spec.fps);
      const frame = new VideoFrame(canvas, { timestamp: ts, duration: next - ts });
      try {
        encoder.encode(frame, { keyFrame: i % keyEvery === 0 });
      } finally {
        frame.close();
      }
      if (i % 15 === 0) onProgress(i, total);
    }
    await encoder.flush();
    if (encoderError) throw encoderError;
    await chain;
    source.close();
    await output.finalize();
  } catch (e) {
    await output.cancel();
    throw e;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  onProgress(total, total);
  const buffer = output.target.buffer;
  if (!buffer) throw new Error('No output');
  const name = `test-${spec.width}x${spec.height}-r${spec.rotation}-${spec.seconds}s.mp4`;
  return new File([buffer], name, { type: 'video/mp4' });
}
