// AudioBuffer or planar channels -> WebCodecs AudioEncoder (AAC-LC) -> Mediabunny packets.

import { EncodedPacket, type EncodedAudioPacketSource } from 'mediabunny';
import { sampleTimestampUs } from './timing';

/** The one audio format the app exports: AAC-LC, 48 kHz, stereo, 128 kbps. */
export const AAC_CONFIG: AudioEncoderConfig = {
  codec: 'mp4a.40.2',
  sampleRate: 48_000,
  numberOfChannels: 2,
  bitrate: 128_000,
};

/** isConfigSupported as true / false, or the error text if it threw. */
export async function probeAudioConfig(config: AudioEncoderConfig): Promise<boolean | string> {
  if (typeof AudioEncoder === 'undefined') return 'AudioEncoder is not available in this browser';
  try {
    const result = await AudioEncoder.isConfigSupported(config);
    return result.supported === true;
  } catch (error) {
    return String(error);
  }
}

export interface EncodedAudio {
  packets: EncodedPacket[];
  /** Metadata of the first chunk that carried a decoder config. Pass it with the first packet. */
  firstMeta: EncodedAudioChunkMetadata | undefined;
  decoderCodec: string;
}

/** Frames per AudioData handed to the encoder. Any size works; this is 0.1 s at 48 kHz. */
const CHUNK_FRAMES = 4800;

/**
 * Encodes a whole AudioBuffer. The buffer's sample rate and channel count must
 * match `config`. Every AudioData is closed after encode().
 */
export async function encodeAudioBuffer(buffer: AudioBuffer, config: AudioEncoderConfig): Promise<EncodedAudio> {
  const channelData = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  return encodeAudioChannels(channelData, buffer.sampleRate, config);
}

/** Counts AudioData objects, to prove every one is closed (export log). */
export interface AudioDataCounter {
  opened: number;
  closed: number;
}

/**
 * Encodes planar channels (works in a Web Worker, where AudioBuffer does not
 * exist). Every AudioData is closed after encode().
 */
export async function encodeAudioChannels(
  channelData: readonly Float32Array[],
  sampleRate: number,
  config: AudioEncoderConfig,
  counter?: AudioDataCounter,
): Promise<EncodedAudio> {
  const length = channelData[0]?.length ?? 0;
  if (sampleRate !== config.sampleRate || channelData.length !== config.numberOfChannels) {
    throw new Error(
      `Audio is ${sampleRate} Hz / ${channelData.length} ch, encoder wants ${config.sampleRate} Hz / ${config.numberOfChannels} ch.`,
    );
  }
  const packets: EncodedPacket[] = [];
  let firstMeta: EncodedAudioChunkMetadata | undefined;
  let decoderCodec = '(none reported)';
  let encoderError: unknown = null;

  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      packets.push(EncodedPacket.fromEncodedChunk(chunk));
      if (!firstMeta && meta?.decoderConfig) {
        firstMeta = meta;
        decoderCodec = meta.decoderConfig.codec;
      }
    },
    error: (error) => {
      encoderError = error;
    },
  });

  const channels = channelData.length;
  try {
    encoder.configure(config);
    for (let offset = 0; offset < length; offset += CHUNK_FRAMES) {
      if (encoderError) throw encoderError;
      const frames = Math.min(CHUNK_FRAMES, length - offset);
      const planar = new Float32Array(frames * channels);
      for (let c = 0; c < channels; c++) {
        const plane = channelData[c];
        if (plane) planar.set(plane.subarray(offset, offset + frames), c * frames);
      }
      const data = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: sampleTimestampUs(offset, sampleRate),
        data: planar,
      });
      if (counter) counter.opened++;
      try {
        encoder.encode(data);
      } finally {
        data.close();
        if (counter) counter.closed++;
      }
    }
    await encoder.flush();
    if (encoderError) throw encoderError;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  return { packets, firstMeta, decoderCodec };
}

/** Adds the packets to the source in order, with the decoder config on the first one. */
export async function writeAudioPackets(source: EncodedAudioPacketSource, encoded: EncodedAudio): Promise<void> {
  for (let i = 0; i < encoded.packets.length; i++) {
    const packet = encoded.packets[i];
    if (packet) await source.add(packet, i === 0 ? encoded.firstMeta : undefined);
  }
}
