// Renders a mix plan (Q6) to stereo 48 kHz channels with OfflineAudioContext.
// Main thread only: OfflineAudioContext does not exist in workers. The export
// worker then encodes the channels to AAC.
//
// Two passes: the voice tracks first (their sum drives the ducking, Q1), then
// every track with its gain curve (volume x fades x ducking).

import { MIX_SAMPLE_RATE, trackGainCurve, type MixPlan, type MixTrack } from '../media/mix-plan';
import type { AudioPayload } from './job';

/** Silence for the whole video: an MP4 with a (silent) audio track plays the same everywhere. */
export function silentAudio(durationS: number, sampleRate = MIX_SAMPLE_RATE): AudioPayload {
  const length = Math.max(1, Math.round(durationS * sampleRate));
  return { channels: [new Float32Array(length), new Float32Array(length)], sampleRate };
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
}

/** decodeAudioData on a 48 kHz context resamples to 48 kHz. Null if the file has no decodable audio. */
export async function decodeAudio(file: Blob): Promise<AudioBuffer | null> {
  try {
    const ctx = new OfflineAudioContext(2, 1, MIX_SAMPLE_RATE);
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    return null;
  }
}

async function renderTracks(plan: MixPlan, tracks: readonly MixTrack[], sources: ReadonlyMap<string, AudioBuffer>, voice: AudioBuffer | null): Promise<AudioBuffer> {
  const length = Math.max(1, Math.round(plan.durationS * MIX_SAMPLE_RATE));
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate: MIX_SAMPLE_RATE });
  const voiceInfo = voice ? { channels: channelsOf(voice), sampleRate: voice.sampleRate } : null;
  for (const track of tracks) {
    const buffer = sources.get(track.id);
    if (!buffer || track.muted) continue;
    const curve = trackGainCurve(plan, track, buffer.duration, voiceInfo);
    const node = new AudioBufferSourceNode(ctx, { buffer });
    const gain = new GainNode(ctx, { gain: curve.gain[0] ?? 0 });
    gain.gain.setValueCurveAtTime(curve.gain, 0, ((curve.gain.length - 1) * curve.stepMs) / 1000);
    node.connect(gain).connect(ctx.destination);
    const available = Math.max(0, buffer.duration - track.offsetS);
    node.start(track.startS, Math.min(track.offsetS, buffer.duration), track.durationS ?? available);
  }
  return ctx.startRendering();
}

/**
 * The full mix. `sources` maps track id -> decoded audio; tracks without a
 * source (missing file, clip without sound) are left out and listed in `skipped`.
 */
export async function renderMix(plan: MixPlan, sources: ReadonlyMap<string, AudioBuffer>): Promise<AudioPayload & { skipped: string[] }> {
  const skipped = plan.tracks.filter((t) => !t.muted && !sources.has(t.id)).map((t) => t.id);
  const voices = plan.tracks.filter((t) => t.role === 'voice');
  const voice = voices.length > 0 ? await renderTracks(plan, voices, sources, null) : null;
  const mix = await renderTracks(plan, plan.tracks, sources, voice);
  // Copy out of the AudioBuffer so the arrays can be transferred to the worker.
  return { channels: channelsOf(mix).map((c) => new Float32Array(c)), sampleRate: MIX_SAMPLE_RATE, skipped };
}
