import { describe, expect, it } from 'vitest';
import { DEFAULT_DUCKING, duckingCurveForVoice, type DuckingSettings } from '../src/media/audio-ducking';
import { dbToGain, toDb } from '../src/media/audio-levels';
import { parseMixPlan, trackEndS, trackGainAt, trackGainCurve, type MixPlan, type MixTrack } from '../src/media/mix-plan';
import { findTracks, IMPORTED_AUDIO_WARNING, parseMusicLibrary } from '../src/media/music-library';

const SR = 48_000;

/** A speech-like burst between `from` and `to` seconds, silence elsewhere. */
function voice(seconds: number, from: number, to: number, amp = 0.3): Float32Array {
  const out = new Float32Array(Math.round(SR * seconds));
  for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) out[i] = amp * Math.sin((2 * Math.PI * 180 * i) / SR);
  return out;
}

describe('ducking envelope', () => {
  for (const depthDb of [10, 12, 14]) {
    it(`drops by the configured ${depthDb} dB while voice is active, then recovers to 0 dB`, () => {
      const settings: DuckingSettings = { ...DEFAULT_DUCKING, depthDb };
      const curve = duckingCurveForVoice([voice(4, 1, 2)], SR, 4, settings);
      const dbAt = (s: number) => curve.db[Math.round((s * 1000) / curve.stepMs)] ?? NaN;
      expect(dbAt(0.5)).toBe(0);
      expect(dbAt(1.0)).toBeCloseTo(-depthDb, 6); // lookahead: already down when speech starts
      expect(dbAt(1.9)).toBeCloseTo(-depthDb, 6);
      expect(dbAt(3.0)).toBe(0); // hold 200 ms + release 300 ms after 2.0 s
      expect(toDb(curve.gain[Math.round(1500 / curve.stepMs)] ?? 0)).toBeCloseTo(-depthDb, 4);
    });
  }

  it('never goes above 0 dB', () => {
    const curve = duckingCurveForVoice([voice(5, 0.5, 1.2), voice(5, 2, 4.8)], SR, 5);
    for (const g of curve.gain) expect(g).toBeLessThanOrEqual(1);
    for (const db of curve.db) expect(db).toBeLessThanOrEqual(0);
  });

  it('moves smoothly: no step faster than the attack and release limits', () => {
    // Choppy "speech": 120 ms bursts with 250 ms gaps.
    const v = new Float32Array(SR * 4);
    for (let k = 0; k < 10; k++) v.set(voice(0.12, 0, 0.12), Math.round((0.2 + k * 0.37) * SR));
    const curve = duckingCurveForVoice([v], SR, 4);
    const down = (DEFAULT_DUCKING.depthDb * curve.stepMs) / DEFAULT_DUCKING.attackMs;
    const up = (DEFAULT_DUCKING.depthDb * curve.stepMs) / DEFAULT_DUCKING.releaseMs;
    for (let i = 1; i < curve.db.length; i++) {
      const step = (curve.db[i] ?? 0) - (curve.db[i - 1] ?? 0);
      expect(step).toBeGreaterThanOrEqual(-down - 1e-6);
      expect(step).toBeLessThanOrEqual(up + 1e-6);
    }
  });

  it('does not duck for quiet room noise below the threshold', () => {
    const noise = voice(2, 0, 2, 0.003); // about -53 dBFS RMS
    const curve = duckingCurveForVoice([noise], SR, 2);
    expect(Math.min(...curve.db)).toBe(0);
  });
});

const MUSIC: MixTrack = {
  id: 'music',
  role: 'music',
  source: { kind: 'file', path: 'music/warm-01.mp3' },
  startS: 0,
  offsetS: 0,
  gainDb: -6,
  fadeInS: 1,
  fadeOutS: 2,
  muted: false,
  duckUnderVoice: true,
};

function plan(tracks: MixTrack[] = [MUSIC], durationS = 10): MixPlan {
  const r = parseMixPlan({ durationS, tracks });
  if (!r.ok) throw new Error(r.error);
  return r.plan;
}

describe('mix plan', () => {
  it('fills defaults and validates', () => {
    const r = parseMixPlan({ durationS: 30, tracks: [{ id: 'v', role: 'voice', source: { kind: 'clip', slotKey: 'clip1' }, startS: 0 }] });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.plan.ducking).toEqual(DEFAULT_DUCKING);
      expect(r.plan.loudnessTargetLufs).toBe(-14);
      expect(r.plan.tracks[0]).toMatchObject({ gainDb: 0, fadeInS: 0, muted: false, duckUnderVoice: false });
    }
  });

  it('rejects ducking outside 10–14 dB, duplicate ids, late tracks and ducking voice', () => {
    expect(parseMixPlan({ durationS: 10, tracks: [], ducking: { ...DEFAULT_DUCKING, depthDb: 20 } }).ok).toBe(false);
    expect(parseMixPlan({ durationS: 10, tracks: [MUSIC, MUSIC] }).ok).toBe(false);
    expect(parseMixPlan({ durationS: 10, tracks: [{ ...MUSIC, startS: 10 }] }).ok).toBe(false);
    expect(parseMixPlan({ durationS: 10, tracks: [{ ...MUSIC, role: 'voice' }] }).ok).toBe(false);
  });

  it('trims to the source and the video', () => {
    expect(trackEndS({ ...MUSIC, offsetS: 2 }, 6, 10)).toBe(4);
    expect(trackEndS({ ...MUSIC, startS: 3 }, 60, 10)).toBe(10);
    expect(trackEndS({ ...MUSIC, durationS: 2 }, 60, 10)).toBe(2);
  });

  it('applies volume and fades', () => {
    const base = dbToGain(-6);
    expect(trackGainAt(MUSIC, 0, 10)).toBe(0);
    expect(trackGainAt(MUSIC, 0.5, 10)).toBeCloseTo(base * 0.5, 10);
    expect(trackGainAt(MUSIC, 5, 10)).toBeCloseTo(base, 10);
    expect(trackGainAt(MUSIC, 9, 10)).toBeCloseTo(base * 0.5, 10);
    expect(trackGainAt(MUSIC, 10, 10)).toBe(0);
    expect(trackGainAt({ ...MUSIC, muted: true }, 5, 10)).toBe(0);
  });

  it('combines volume, fades and ducking in one curve', () => {
    const p = plan();
    const v = { channels: [voice(10, 4, 6)], sampleRate: SR };
    const curve = trackGainCurve(p, MUSIC, 60, v);
    const at = (s: number) => curve.gain[Math.round((s * 1000) / curve.stepMs)] ?? NaN;
    expect(toDb(at(3))).toBeCloseTo(-6, 4);
    expect(toDb(at(5))).toBeCloseTo(-6 - 12, 4);
    expect(toDb(at(7))).toBeCloseTo(-6, 4);
    expect(curve.gain.length).toBe(10_000 / 5 + 1);
    // A track that does not duck ignores the voice.
    const plain = trackGainCurve(p, { ...MUSIC, duckUnderVoice: false }, 60, v);
    expect(toDb(plain.gain[1000] ?? 0)).toBeCloseTo(-6, 4);
  });
});

const GOOD_TRACK = {
  id: 'warm-01',
  title: 'Warm morning',
  file: 'music\\warm-01.mp3',
  mood: ['warm', 'calm'],
  durationS: 95,
  licence: {
    name: 'Example Licence',
    source: 'https://example.com/warm-01',
    note: 'Royalty-free for commercial video; checked by Yonas on 2026-12-01.',
    commercialUse: true,
    attributionRequired: false,
  },
};

describe('music library manifest', () => {
  it('accepts a track with a licence note and normalises its path', () => {
    const r = parseMusicLibrary({ version: 1, tracks: [GOOD_TRACK] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.library.tracks[0]?.file).toBe('music/warm-01.mp3');
  });

  it('requires a licence note, commercial use, and attribution text when needed', () => {
    const noNote = { ...GOOD_TRACK, licence: { ...GOOD_TRACK.licence, note: '' } };
    const r1 = parseMusicLibrary({ version: 1, tracks: [noNote] });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toContain('licence note');
    const noLicence = { ...GOOD_TRACK, licence: undefined };
    expect(parseMusicLibrary({ version: 1, tracks: [noLicence] }).ok).toBe(false);
    expect(parseMusicLibrary({ version: 1, tracks: [{ ...GOOD_TRACK, licence: { ...GOOD_TRACK.licence, commercialUse: false } }] }).ok).toBe(false);
    const r2 = parseMusicLibrary({ version: 1, tracks: [{ ...GOOD_TRACK, licence: { ...GOOD_TRACK.licence, attributionRequired: true } }] });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toContain('attribution text is required');
  });

  it('rejects absolute paths and duplicate ids', () => {
    expect(parseMusicLibrary({ version: 1, tracks: [{ ...GOOD_TRACK, file: 'C:\\Music\\a.mp3' }] }).ok).toBe(false);
    expect(parseMusicLibrary({ version: 1, tracks: [{ ...GOOD_TRACK, file: '../a.mp3' }] }).ok).toBe(false);
    expect(parseMusicLibrary({ version: 1, tracks: [GOOD_TRACK, GOOD_TRACK] }).ok).toBe(false);
  });

  it('finds tracks by mood and length', () => {
    const r = parseMusicLibrary({
      version: 1,
      tracks: [GOOD_TRACK, { ...GOOD_TRACK, id: 'short-01', durationS: 20 }, { ...GOOD_TRACK, id: 'party-01', mood: ['festive'], durationS: 40 }],
    });
    if (!r.ok) throw new Error(r.error);
    expect(findTracks(r.library, { mood: 'warm', minDurationS: 30 }).map((t) => t.id)).toEqual(['warm-01']);
    expect(findTracks(r.library).map((t) => t.id)).toEqual(['short-01', 'party-01', 'warm-01']);
    expect(IMPORTED_AUDIO_WARNING).toContain('licensing is your responsibility');
  });
});
