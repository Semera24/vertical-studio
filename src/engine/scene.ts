// Scenes and the scene runner.
//
// A scene is a pure function of time: render(ctx, t, inputs). The same t and
// inputs must always draw the same picture, whatever was drawn before. No
// Date.now(), no unseeded random, no DOM reads, no state kept between calls.
// The preview and the exporter both draw through the runner below.

import type { DrawContext } from './context';

export const FRAME_WIDTH = 1080;
export const FRAME_HEIGHT = 1920;
export const DEFAULT_FPS = 30;

export interface Scene<I> {
  readonly id: string;
  /** Draws the whole 1080x1920 frame at time `t` seconds. */
  render(ctx: DrawContext, t: number, inputs: I): void;
}

export interface Timeline {
  fps: number;
  durationS: number;
}

/** Number of frames in a timeline. 5 s at 30 fps is 150 (frames 0..149). */
export function frameCount(timeline: Timeline): number {
  return Math.max(0, Math.round(timeline.durationS * timeline.fps));
}

/** Time in seconds at which frame `index` starts. */
export function frameTime(index: number, fps: number): number {
  return index / fps;
}

/** Frame showing at time `t` (the last frame that started at or before t), clamped to the timeline. */
export function frameAtTime(t: number, timeline: Timeline): number {
  const count = frameCount(timeline);
  if (count === 0) return 0;
  // The small epsilon keeps 1.0 s at 30 fps on frame 30, despite float error.
  const index = Math.floor(t * timeline.fps + 1e-9);
  return Math.min(count - 1, Math.max(0, index));
}

export interface SceneRunner {
  readonly frameCount: number;
  readonly timeline: Timeline;
  timeAt(index: number): number;
  frameAt(t: number): number;
  /** Draws frame `index`. Throws for an index outside the timeline. */
  draw(ctx: DrawContext, index: number): void;
}

export function createRunner<I>(scene: Scene<I>, inputs: I, timeline: Timeline): SceneRunner {
  if (!(timeline.fps > 0)) throw new Error(`fps must be positive, got ${timeline.fps}`);
  if (!(timeline.durationS >= 0)) throw new Error(`duration must be 0 or more, got ${timeline.durationS}`);
  const count = frameCount(timeline);
  return {
    frameCount: count,
    timeline,
    timeAt: (index) => frameTime(index, timeline.fps),
    frameAt: (t) => frameAtTime(t, timeline),
    draw(ctx, index) {
      if (!Number.isInteger(index) || index < 0 || index >= count) {
        throw new RangeError(`Frame ${index} is outside 0..${count - 1}`);
      }
      scene.render(ctx, frameTime(index, timeline.fps), inputs);
    },
  };
}
