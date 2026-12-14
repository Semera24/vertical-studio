// Can this browser decode a clip? Uses WebCodecs isConfigSupported with the
// decoder config read from the file (CLAUDE.md: feature-detect, never assume).
// The WebCodecs calls are injected so the rule is unit-tested in Node.

import { decodeFailure, type Decodability } from './model';

export type VideoSupportCheck = (config: VideoDecoderConfig) => Promise<{ supported?: boolean }>;
export type AudioSupportCheck = (config: AudioDecoderConfig) => Promise<{ supported?: boolean }>;

/** The browser's VideoDecoder.isConfigSupported, or null where WebCodecs is missing. */
export function browserVideoCheck(): VideoSupportCheck | null {
  return typeof VideoDecoder === 'undefined' ? null : (config) => VideoDecoder.isConfigSupported(config);
}

export function browserAudioCheck(): AudioSupportCheck | null {
  return typeof AudioDecoder === 'undefined' ? null : (config) => AudioDecoder.isConfigSupported(config);
}

async function decide<C>(
  config: C | null,
  codec: string | null,
  name: string,
  check: ((config: C) => Promise<{ supported?: boolean }>) | null,
): Promise<Decodability> {
  if (!check) return decodeFailure('no-webcodecs', codec, name);
  if (!config) return decodeFailure(codec === null ? 'unknown-codec' : 'unsupported-codec', codec, name);
  try {
    const result = await check(config);
    return result.supported === true ? { ok: true } : decodeFailure('unsupported-codec', codec, name);
  } catch {
    // isConfigSupported throws a TypeError for a config it cannot even parse.
    return decodeFailure(codec === null ? 'unknown-codec' : 'unsupported-codec', codec, name);
  }
}

export function checkVideoDecodable(config: VideoDecoderConfig | null, codec: string | null, name: string, check: VideoSupportCheck | null): Promise<Decodability> {
  return decide(config, codec, name, check);
}

export function checkAudioDecodable(config: AudioDecoderConfig | null, codec: string | null, name: string, check: AudioSupportCheck | null): Promise<Decodability> {
  return decide(config, codec, name, check);
}
