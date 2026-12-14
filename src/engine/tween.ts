// Tweens: pure functions of time. No state, no clocks.

import { linear, type Easing } from './easing';

export function lerp(from: number, to: number, p: number): number {
  return from + (to - from) * p;
}

/**
 * Linear progress of `t` through [start, start + duration], clamped to 0..1.
 * A zero or negative duration jumps from 0 to 1 at `start`.
 */
export function progress(t: number, start: number, duration: number): number {
  if (duration <= 0) return t >= start ? 1 : 0;
  const p = (t - start) / duration;
  return p <= 0 ? 0 : p >= 1 ? 1 : p;
}

export interface TweenSpec {
  from: number;
  to: number;
  /** Start time in seconds. */
  start: number;
  /** Length in seconds. */
  duration: number;
  ease?: Easing;
}

/** Value of the tween at time `t`. Holds `from` before start and `to` after the end. */
export function tween(t: number, spec: TweenSpec): number {
  const ease = spec.ease ?? linear;
  return lerp(spec.from, spec.to, ease(progress(t, spec.start, spec.duration)));
}

export interface Keyframe {
  /** Time in seconds. */
  t: number;
  value: number;
  /** Easing used on the way from the previous keyframe to this one. */
  ease?: Easing;
}

/**
 * Value at time `t` from keyframes sorted by time. Holds the first value before
 * the first keyframe and the last value after the last one.
 */
export function keyframes(t: number, frames: readonly Keyframe[]): number {
  const first = frames[0];
  if (!first) throw new Error('keyframes() needs at least one keyframe.');
  if (t <= first.t) return first.value;
  for (let i = 1; i < frames.length; i++) {
    const b = frames[i];
    const a = frames[i - 1];
    if (!a || !b) continue;
    if (t < b.t) {
      const ease = b.ease ?? linear;
      return lerp(a.value, b.value, ease(progress(t, a.t, b.t - a.t)));
    }
  }
  return frames[frames.length - 1]?.value ?? first.value;
}

/**
 * Seeded pseudo-random numbers (mulberry32). Scenes that want "random" motion
 * must use this with a fixed seed so every render of a frame is identical.
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The `index`-th value of the seeded sequence, without keeping a generator around. */
export function randomAt(seed: number, index: number): number {
  return seededRandom((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0)();
}
