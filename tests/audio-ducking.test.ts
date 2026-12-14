import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DUCKING,
  detectVoice,
  duckingCurveDb,
  duckingCurveForVoice,
  windowRmsDb,
  type DuckingSettings,
} from '../src/media/audio-ducking';
import { dbToGain, peakDbfs, rmsDbfs, toDb } from '../src/media/audio-levels';

const SR = 48_000;

function tone(seconds: number, amp: number, from = 0, to = seconds): Float32Array {
  const out = new Float32Array(Math.round(SR * seconds));
  for (let i = Math.round(from * SR); i < Math.round(to * SR) && i < out.length; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * 200 * i) / SR);
  }
  return out;
}

describe('levels', () => {
  it('measures a full-scale sine at 0 dBFS peak and about -3 dBFS RMS', () => {
    const s = tone(1, 1);
    expect(peakDbfs([s])).toBeCloseTo(0, 2);
    expect(rmsDbfs([s])).toBeCloseTo(-3.01, 1);
  });
  it('treats silence as -Infinity', () => {
    expect(peakDbfs([new Float32Array(10)])).toBe(-Infinity);
    expect(rmsDbfs([new Float32Array(10)])).toBe(-Infinity);
  });
  it('converts dB both ways', () => {
    expect(dbToGain(-12)).toBeCloseTo(0.2512, 4);
    expect(toDb(dbToGain(-12))).toBeCloseTo(-12, 6);
  });
});

describe('voice detection', () => {
  it('finds loud windows and holds through short gaps', () => {
    const rms = windowRmsDb([tone(1, 0.3, 0.2, 0.4)], SR, 50);
    expect(rms).toHaveLength(20);
    const voice = detectVoice(rms, -40, 2);
    expect(voice.slice(0, 4).every((v) => !v)).toBe(true);
    expect(voice.slice(4, 8).every(Boolean)).toBe(true);
    expect(voice[8]).toBe(true); // hold
    expect(voice[9]).toBe(true); // hold
    expect(voice[10]).toBe(false);
  });
});

describe('ducking curve', () => {
  const settings: DuckingSettings = { ...DEFAULT_DUCKING, lookaheadMs: 0, holdMs: 0 };
  const voice = [false, false, true, true, true, true, true, true, true, true, false, false, false, false, false, false, false, false, false, false];

  it('drops by the configured depth while voice is active and recovers after', () => {
    const db = duckingCurveDb(voice, settings, 1000, 5);
    expect(db[0]).toBe(0);
    // Voice from 100 ms; attack 50 ms -> fully down by 150 ms.
    expect(db[Math.round(160 / 5)]).toBeCloseTo(-12, 5);
    expect(db[Math.round(490 / 5)]).toBeCloseTo(-12, 5);
    // Voice ends at 500 ms; release 300 ms -> back to 0 by 800 ms.
    expect(db[Math.round(650 / 5)]).toBeLessThan(-3);
    expect(db[Math.round(810 / 5)]).toBe(0);
    expect(db[db.length - 1]).toBe(0);
  });

  it('never goes above 0 dB or below -depth', () => {
    const db = duckingCurveDb(voice, settings, 1000, 5);
    for (const v of db) {
      expect(v).toBeLessThanOrEqual(0);
      expect(v).toBeGreaterThanOrEqual(-12);
    }
  });

  it('limits each step to the attack and release speeds', () => {
    const db = duckingCurveDb(voice, settings, 1000, 5);
    const maxDown = (12 * 5) / 50;
    const maxUp = (12 * 5) / 300;
    for (let i = 1; i < db.length; i++) {
      const step = (db[i] ?? 0) - (db[i - 1] ?? 0);
      expect(step).toBeGreaterThanOrEqual(-maxDown - 1e-6);
      expect(step).toBeLessThanOrEqual(maxUp + 1e-6);
    }
  });

  it('looks ahead so the music is already down when the voice starts', () => {
    const db = duckingCurveDb(voice, { ...settings, lookaheadMs: 50 }, 1000, 5);
    expect(db[Math.round(100 / 5)]).toBeCloseTo(-12, 5);
  });

  it('builds a linear gain curve from voice samples', () => {
    const curve = duckingCurveForVoice([tone(2, 0.3, 0.5, 1.0)], SR, 2);
    expect(curve.gain).toHaveLength(2000 / 5 + 1);
    expect(curve.gain[0]).toBe(1);
    expect(curve.gain[Math.round(750 / 5)]).toBeCloseTo(dbToGain(-12), 5);
    expect(curve.gain[curve.gain.length - 1]).toBe(1);
    expect(curve.voiceFraction).toBeGreaterThan(0.2);
  });
});
