// Mix plan: what plays when, how loud, and what ducks. One plan feeds both the
// preview and the export mix, so they sound the same (B8).

import * as z from 'zod';
import { DEFAULT_DUCKING, duckingCurveForVoice, type DuckingSettings } from './audio-ducking';
import { dbToGain } from './audio-levels';

export const MIX_SAMPLE_RATE = 48_000;
/** Requirements A5. Normalisation itself is not implemented yet. */
export const LOUDNESS_TARGET_LUFS = -14;

const sourceSchema = z.discriminatedUnion('kind', [
  /** A file in the project or the music library (relative path). */
  z.strictObject({ kind: z.literal('file'), path: z.string().min(1) }),
  /** The audio of a clip placed in a template slot. */
  z.strictObject({ kind: z.literal('clip'), slotKey: z.string().min(1) }),
]);

export const mixTrackSchema = z
  .strictObject({
    id: z.string().min(1),
    role: z.enum(['voice', 'music', 'clip', 'effect']),
    source: sourceSchema,
    /** Where it starts on the video timeline (s). */
    startS: z.number().min(0),
    /** Where in the source to start reading (s) — the trim (A3). */
    offsetS: z.number().min(0).default(0),
    /** How long it plays (s); absent = until the source or the video ends. */
    durationS: z.number().positive().optional(),
    gainDb: z.number().min(-60).max(12).default(0),
    fadeInS: z.number().min(0).max(10).default(0),
    fadeOutS: z.number().min(0).max(10).default(0),
    /** A6: keep, mute or replace clip audio; muting is per track. */
    muted: z.boolean().default(false),
    /** Lower this track while voice is active (music, usually). */
    duckUnderVoice: z.boolean().default(false),
  })
  .refine((t) => t.role !== 'voice' || !t.duckUnderVoice, { message: 'a voice track cannot duck under voice' });

export const duckingSchema = z.strictObject({
  /** A4: 10–14 dB. */
  depthDb: z.number().min(10).max(14),
  thresholdDb: z.number().min(-80).max(-10),
  windowMs: z.number().min(10).max(200),
  attackMs: z.number().min(5).max(500),
  releaseMs: z.number().min(20).max(2000),
  lookaheadMs: z.number().min(0).max(500),
  holdMs: z.number().min(0).max(1000),
});

export const mixPlanSchema = z
  .strictObject({
    durationS: z.number().positive(),
    tracks: z.array(mixTrackSchema),
    ducking: duckingSchema.default(DEFAULT_DUCKING),
    loudnessTargetLufs: z.number().min(-30).max(-6).default(LOUDNESS_TARGET_LUFS),
  })
  .superRefine((plan, ctx) => {
    const ids = new Set<string>();
    plan.tracks.forEach((t, i) => {
      if (ids.has(t.id)) ctx.addIssue({ code: 'custom', message: `duplicate track id "${t.id}"`, path: ['tracks', i, 'id'] });
      ids.add(t.id);
      if (t.startS >= plan.durationS) ctx.addIssue({ code: 'custom', message: `track "${t.id}" starts after the video ends`, path: ['tracks', i, 'startS'] });
    });
  });

export type MixTrack = z.infer<typeof mixTrackSchema>;
export type MixPlan = z.infer<typeof mixPlanSchema>;

export type MixPlanResult = { ok: true; plan: MixPlan } | { ok: false; error: string };

export function parseMixPlan(json: unknown): MixPlanResult {
  const r = mixPlanSchema.safeParse(json);
  return r.success ? { ok: true, plan: r.data } : { ok: false, error: z.prettifyError(r.error) };
}

/** When the track stops on the timeline, given its source length. */
export function trackEndS(track: MixTrack, sourceDurationS: number, videoDurationS: number): number {
  const available = Math.max(0, sourceDurationS - track.offsetS);
  const length = Math.min(track.durationS ?? available, available);
  return Math.min(videoDurationS, track.startS + length);
}

/**
 * Linear gain of a track at timeline time t from its volume and fades only
 * (no ducking). 0 outside [startS, endS) and when muted. Fades are linear in
 * amplitude and, if they overlap on a short track, the smaller one wins.
 */
export function trackGainAt(track: MixTrack, t: number, endS: number): number {
  if (track.muted || t < track.startS || t >= endS) return 0;
  const base = dbToGain(track.gainDb);
  const fadeIn = track.fadeInS > 0 ? Math.min(1, (t - track.startS) / track.fadeInS) : 1;
  const fadeOut = track.fadeOutS > 0 ? Math.min(1, (endS - t) / track.fadeOutS) : 1;
  return base * Math.max(0, Math.min(fadeIn, fadeOut));
}

export interface GainCurve {
  /** Linear gain every `stepMs`, from 0 to the video's end inclusive. */
  gain: Float32Array;
  stepMs: number;
}

/**
 * The full gain curve of one track: volume × fades × ducking (when the track
 * ducks and a voice is given). Feed it to AudioParam.setValueCurveAtTime.
 */
export function trackGainCurve(
  plan: MixPlan,
  track: MixTrack,
  sourceDurationS: number,
  voice: { channels: readonly Float32Array[]; sampleRate: number } | null,
  stepMs = 5,
): GainCurve {
  const end = trackEndS(track, sourceDurationS, plan.durationS);
  const steps = Math.max(1, Math.ceil((plan.durationS * 1000) / stepMs));
  const gain = new Float32Array(steps + 1);
  const duck = track.duckUnderVoice && voice ? duckingCurveForVoice(voice.channels, voice.sampleRate, plan.durationS, plan.ducking, stepMs).gain : null;
  for (let s = 0; s <= steps; s++) {
    const t = (s * stepMs) / 1000;
    gain[s] = trackGainAt(track, t, end) * (duck?.[s] ?? 1);
  }
  return { gain, stepMs };
}

export type { DuckingSettings };
