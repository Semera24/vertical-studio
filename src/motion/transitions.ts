// Transitions between two clips: pure functions of progress p (0..1) that say
// how the outgoing layer A and the incoming layer B look. 0.2–0.6 s each.

import type { DrawContext } from '../engine/context';
import { easeInOutCubic, easeOutCubic, type Easing } from '../engine/easing';
import { FRAME_HEIGHT, FRAME_WIDTH } from '../engine/scene';
import { drawLayer, HIDDEN, SHOWN, type LayerState } from './layer';

export type Direction = 'up' | 'down' | 'left' | 'right';
export const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

export const TRANSITION_IDS = ['cut', 'crossfade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'zoom-push', 'wipe'] as const;
export type TransitionId = (typeof TRANSITION_IDS)[number];

export interface TransitionInfo {
  id: TransitionId;
  label: string;
  /** Allowed length in seconds (requirements: 0.2–0.6 s). */
  minDuration: number;
  maxDuration: number;
  defaultDuration: number;
}

export const TRANSITIONS: readonly TransitionInfo[] = [
  { id: 'cut', label: 'Cut', minDuration: 0.2, maxDuration: 0.6, defaultDuration: 0.2 },
  { id: 'crossfade', label: 'Crossfade', minDuration: 0.2, maxDuration: 0.6, defaultDuration: 0.4 },
  { id: 'slide-up', label: 'Slide up', minDuration: 0.2, maxDuration: 0.6, defaultDuration: 0.4 },
  { id: 'slide-down', label: 'Slide down', minDuration: 0.2, maxDuration: 0.6, defaultDuration: 0.4 },
  { id: 'slide-left', label: 'Slide left', minDuration: 0.2, maxDuration: 0.6, defaultDuration: 0.4 },
  { id: 'slide-right', label: 'Slide right', minDuration: 0.2, maxDuration: 0.6, defaultDuration: 0.4 },
  { id: 'zoom-push', label: 'Zoom push', minDuration: 0.3, maxDuration: 0.6, defaultDuration: 0.5 },
  { id: 'wipe', label: 'Wipe', minDuration: 0.2, maxDuration: 0.6, defaultDuration: 0.4 },
];

export interface TransitionState {
  a: LayerState;
  b: LayerState;
  /** Which layer is drawn first (underneath). */
  bottom: 'a' | 'b';
}

export interface TransitionOptions {
  ease?: Easing;
  width?: number;
  height?: number;
  /** Wipe direction (the edge moves this way). Default 'right'. */
  wipeDirection?: Direction;
}

const clamp01 = (p: number): number => (p <= 0 ? 0 : p >= 1 ? 1 : p);

/** Offsets for "the picture moves toward `dir` by fraction e". */
function shift(dir: Direction, e: number, w: number, h: number): { dx: number; dy: number } {
  switch (dir) {
    case 'up':
      return { dx: 0, dy: -h * e };
    case 'down':
      return { dx: 0, dy: h * e };
    case 'left':
      return { dx: -w * e, dy: 0 };
    case 'right':
      return { dx: w * e, dy: 0 };
  }
}

export function transitionState(id: TransitionId, progress: number, options: TransitionOptions = {}): TransitionState {
  const w = options.width ?? FRAME_WIDTH;
  const h = options.height ?? FRAME_HEIGHT;
  const p = clamp01(progress);
  const e = (options.ease ?? easeInOutCubic)(p);
  switch (id) {
    case 'cut':
      // Switches in the middle of the window.
      return p < 0.5 ? { a: SHOWN, b: HIDDEN, bottom: 'a' } : { a: HIDDEN, b: SHOWN, bottom: 'a' };
    case 'crossfade':
      // A stays opaque underneath so the frame never shows through.
      return { a: p < 1 ? SHOWN : HIDDEN, b: { ...SHOWN, alpha: e, visible: e > 0 }, bottom: 'a' };
    case 'slide-up':
    case 'slide-down':
    case 'slide-left':
    case 'slide-right': {
      const dir: Direction = id === 'slide-up' ? 'up' : id === 'slide-down' ? 'down' : id === 'slide-left' ? 'left' : 'right';
      const out = shift(dir, e, w, h);
      const inc = shift(dir, e - 1, w, h);
      return {
        a: { ...SHOWN, ...out, visible: p < 1 },
        b: { ...SHOWN, ...inc, visible: p > 0 },
        bottom: 'a',
      };
    }
    case 'zoom-push': {
      // A rushes toward the viewer and fades; B settles in from slightly large.
      const ez = easeOutCubic(p);
      return {
        a: { ...SHOWN, scale: 1 + 0.5 * e, alpha: 1 - e, visible: p < 1 },
        b: { ...SHOWN, scale: 1 + 0.15 * (1 - ez), visible: p > 0 },
        bottom: 'b',
      };
    }
    case 'wipe': {
      const dir = options.wipeDirection ?? 'right';
      const clip =
        dir === 'right'
          ? { x: 0, y: 0, width: w * e, height: h }
          : dir === 'left'
            ? { x: w * (1 - e), y: 0, width: w * e, height: h }
            : dir === 'down'
              ? { x: 0, y: 0, width: w, height: h * e }
              : { x: 0, y: h * (1 - e), width: w, height: h * e };
      return { a: { ...SHOWN, visible: p < 1 }, b: { ...SHOWN, clip, visible: p > 0 }, bottom: 'a' };
    }
  }
}

/** Draws A and B according to the transition at progress p. */
export function drawTransition(
  ctx: DrawContext,
  id: TransitionId,
  progress: number,
  drawA: () => void,
  drawB: () => void,
  options: TransitionOptions = {},
): void {
  const state = transitionState(id, progress, options);
  const w = options.width ?? FRAME_WIDTH;
  const h = options.height ?? FRAME_HEIGHT;
  const layers: Array<[LayerState, () => void]> = [
    [state.a, drawA],
    [state.b, drawB],
  ];
  if (state.bottom === 'b') layers.reverse();
  for (const [layer, draw] of layers) drawLayer(ctx, layer, w, h, draw);
}

export function isTransitionId(value: string): value is TransitionId {
  return (TRANSITION_IDS as readonly string[]).includes(value);
}
