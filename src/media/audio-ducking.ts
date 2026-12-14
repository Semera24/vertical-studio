// Ducking: lower the music while the voice is active. Pure functions of the
// voice samples, so preview and export compute the same curve.
//
// Steps: (1) RMS of the voice in fixed windows; (2) a window is "voice" when its
// RMS is above a threshold, held on for a short time to bridge gaps between
// words; (3) a gain curve in dB that moves toward -depth while voice is active
// and back to 0 otherwise, limited to the attack and release speeds. Because the
// export is offline, the curve can look ahead so the music is already down when
// the first word starts.

import { dbToGain } from './audio-levels';

export interface DuckingSettings {
  /** How far the music drops while voice is active, in dB (positive number). */
  depthDb: number;
  /** Voice window RMS above this (dBFS) counts as speech. */
  thresholdDb: number;
  /** RMS window length. */
  windowMs: number;
  /** Time to go from 0 dB to -depthDb. */
  attackMs: number;
  /** Time to go from -depthDb back to 0 dB. */
  releaseMs: number;
  /** Start ducking this long before speech starts (offline only). */
  lookaheadMs: number;
  /** Keep "voice" on this long after the last loud window, to bridge gaps between words. */
  holdMs: number;
}

/**
 * Defaults. depth, window, attack and release come from the task; threshold,
 * lookahead and hold are my choices (see docs/questions.md, "Ducking threshold").
 */
export const DEFAULT_DUCKING: DuckingSettings = {
  depthDb: 12,
  thresholdDb: -40,
  windowMs: 50,
  attackMs: 50,
  releaseMs: 300,
  lookaheadMs: 50,
  holdMs: 200,
};

/** RMS in dBFS of each consecutive window (the last one may be shorter). Silence is -Infinity. */
export function windowRmsDb(channels: readonly Float32Array[], sampleRate: number, windowMs: number): number[] {
  const length = Math.max(0, ...channels.map((c) => c.length));
  const windowSize = Math.max(1, Math.round((sampleRate * windowMs) / 1000));
  const out: number[] = [];
  for (let start = 0; start < length; start += windowSize) {
    const end = Math.min(length, start + windowSize);
    let sum = 0;
    let count = 0;
    for (const data of channels) {
      for (let i = start; i < end && i < data.length; i++) {
        const v = data[i] ?? 0;
        sum += v * v;
      }
      count += end - start;
    }
    const rms = count === 0 ? 0 : Math.sqrt(sum / count);
    out.push(rms > 0 ? 20 * Math.log10(rms) : -Infinity);
  }
  return out;
}

/** true for each window above the threshold, extended by `holdWindows` after each loud window. */
export function detectVoice(rmsDb: readonly number[], thresholdDb: number, holdWindows: number): boolean[] {
  const out: boolean[] = [];
  let holdLeft = 0;
  for (const db of rmsDb) {
    if (db > thresholdDb) {
      holdLeft = holdWindows;
      out.push(true);
    } else if (holdLeft > 0) {
      holdLeft--;
      out.push(true);
    } else {
      out.push(false);
    }
  }
  return out;
}

/**
 * Music gain in dB, one value every `stepMs` from 0 to `durationMs` inclusive.
 * Values are always between -depthDb and 0. Each step moves at most
 * depthDb * stepMs / attackMs down or depthDb * stepMs / releaseMs up.
 */
export function duckingCurveDb(
  voice: readonly boolean[],
  settings: DuckingSettings,
  durationMs: number,
  stepMs: number,
): Float32Array {
  const steps = Math.max(1, Math.ceil(durationMs / stepMs));
  const out = new Float32Array(steps + 1);
  const depth = Math.abs(settings.depthDb);
  const down = settings.attackMs > 0 ? (depth * stepMs) / settings.attackMs : depth;
  const up = settings.releaseMs > 0 ? (depth * stepMs) / settings.releaseMs : depth;

  let current = 0;
  for (let s = 0; s <= steps; s++) {
    const tMs = s * stepMs + settings.lookaheadMs;
    const w = Math.floor(tMs / settings.windowMs);
    const target = voice[w] === true ? -depth : 0;
    if (current > target) current = Math.max(target, current - down);
    else if (current < target) current = Math.min(target, current + up);
    out[s] = current;
  }
  return out;
}

export interface DuckingCurve {
  /** Gain in dB per step. */
  db: Float32Array;
  /** Same curve as linear gain, ready for AudioParam.setValueCurveAtTime. */
  gain: Float32Array;
  stepMs: number;
  /** Fraction of voice windows detected as speech. */
  voiceFraction: number;
}

/** Whole pipeline: voice samples -> music gain curve covering `durationS`. */
export function duckingCurveForVoice(
  voiceChannels: readonly Float32Array[],
  sampleRate: number,
  durationS: number,
  settings: DuckingSettings = DEFAULT_DUCKING,
  stepMs = 5,
): DuckingCurve {
  const rms = windowRmsDb(voiceChannels, sampleRate, settings.windowMs);
  const holdWindows = Math.round(settings.holdMs / settings.windowMs);
  const voice = detectVoice(rms, settings.thresholdDb, holdWindows);
  const db = duckingCurveDb(voice, settings, durationS * 1000, stepMs);
  const gain = db.map((v) => dbToGain(v));
  const voiceFraction = voice.length === 0 ? 0 : voice.filter(Boolean).length / voice.length;
  return { db, gain, stepMs, voiceFraction };
}
