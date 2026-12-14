// Canvas frames -> WebCodecs VideoEncoder -> Mediabunny packet source.
// Moved out of spikes/s1-export so S1 and S3 (and later the real exporter) share it.

import { EncodedPacket, type EncodedVideoPacketSource } from 'mediabunny';
import { frameDurationUs, frameTimestampUs } from './timing';

export type HardwareAcceleration = 'prefer-hardware' | 'no-preference' | 'prefer-software';

/** H.264 encoder config for MP4: length-prefixed NAL units plus an avcC description. */
export function h264Config(
  codec: string,
  width: number,
  height: number,
  fps: number,
  bitrate: number,
  hardwareAcceleration: HardwareAcceleration,
): VideoEncoderConfig {
  return {
    codec,
    width,
    height,
    bitrate,
    bitrateMode: 'variable',
    framerate: fps,
    hardwareAcceleration,
    latencyMode: 'quality',
    avc: { format: 'avc' },
  };
}

/** isConfigSupported as true / false, or the error text if it threw. */
export async function probeVideoConfig(config: VideoEncoderConfig): Promise<boolean | string> {
  try {
    const result = await VideoEncoder.isConfigSupported(config);
    return result.supported === true;
  } catch (error) {
    return String(error);
  }
}

export type FrameContext = OffscreenCanvasRenderingContext2D;

export interface EncodeFramesOptions {
  /** Packet source already added to an Output that has been started. Not closed here. */
  source: EncodedVideoPacketSource;
  config: VideoEncoderConfig;
  fps: number;
  totalFrames: number;
  keyFrameEvery: number;
  /** Draws frame `frameIndex` onto the canvas. Must be a pure function of the index. */
  render: (ctx: FrameContext, frameIndex: number) => void;
  /** Called after each frame is drawn, e.g. to update a preview or a status line. */
  onFrame?: (frameIndex: number, canvas: OffscreenCanvas) => void;
  /** Most frames allowed to wait in the encoder queue. Keeps memory flat. */
  maxQueue?: number;
}

export interface EncodeFramesResult {
  /** Codec string the encoder reported in its decoder config. */
  decoderCodec: string;
}

/**
 * Renders and encodes every frame, adding packets to `source` in decode order.
 * Each VideoFrame is closed right after encode(). The caller closes the source
 * and finalizes (or cancels) the Output.
 */
export async function encodeFrames(options: EncodeFramesOptions): Promise<EncodeFramesResult> {
  const { source, config, fps, totalFrames, keyFrameEvery, render, onFrame } = options;
  const maxQueue = options.maxQueue ?? 4;

  // The encoder callback cannot be awaited, so packets are chained in order.
  let writeChain: Promise<void> = Promise.resolve();
  let encoderError: unknown = null;
  let decoderCodec = '(none reported)';
  let sentDecoderConfig = false;

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const packet = EncodedPacket.fromEncodedChunk(chunk);
      let packetMeta: EncodedVideoChunkMetadata | undefined;
      if (!sentDecoderConfig && meta?.decoderConfig) {
        packetMeta = meta;
        sentDecoderConfig = true;
        decoderCodec = meta.decoderConfig.codec;
      }
      writeChain = writeChain.then(() => source.add(packet, packetMeta));
    },
    error: (error) => {
      encoderError = error;
    },
  });

  const canvas = new OffscreenCanvas(config.width, config.height);
  const ctx = canvas.getContext('2d');
  try {
    if (!ctx) throw new Error('Could not create a 2D context on OffscreenCanvas.');
    encoder.configure(config);

    for (let i = 0; i < totalFrames; i++) {
      if (encoderError) throw encoderError;
      while (encoder.encodeQueueSize > maxQueue) {
        await new Promise<void>((resolve) => encoder.addEventListener('dequeue', () => resolve(), { once: true }));
      }

      render(ctx, i);
      const frame = new VideoFrame(canvas, {
        timestamp: frameTimestampUs(i, fps),
        duration: frameDurationUs(i, fps),
      });
      try {
        encoder.encode(frame, { keyFrame: i % keyFrameEvery === 0 });
      } finally {
        frame.close();
      }
      onFrame?.(i, canvas);
    }

    await encoder.flush();
    if (encoderError) throw encoderError;
    await writeChain;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  return { decoderCodec };
}

// H.264 High profile at level 4.0 (fits 1080x1920 at 30 fps), then 4.2; each
// with hardware first. Same order as the S1 spike, which measured it.
const H264_CODECS = ['avc1.640028', 'avc1.64002a'] as const;
const ACCELERATIONS: readonly HardwareAcceleration[] = ['prefer-hardware', 'no-preference', 'prefer-software'];

/** The first H.264 config this browser accepts, or null if it cannot encode H.264 at this size. */
export async function pickH264Config(width: number, height: number, fps: number, bitrate: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of H264_CODECS) {
    for (const accel of ACCELERATIONS) {
      const config = h264Config(codec, width, height, fps, bitrate, accel);
      if ((await probeVideoConfig(config)) === true) return config;
    }
  }
  return null;
}
