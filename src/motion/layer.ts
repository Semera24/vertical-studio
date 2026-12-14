// A layer's look at one moment of a transition: pure data that a drawing
// helper applies to the canvas. Keeping motion as data makes it testable.

import type { DrawContext } from '../engine/context';
import type { Rect } from '../engine/safe-zones';

export interface LayerState {
  visible: boolean;
  alpha: number;
  /** Offset in frame pixels. */
  dx: number;
  dy: number;
  /** Scale around the frame centre (or the given origin). */
  scale: number;
  /** Only this part of the frame shows, or null for all of it. */
  clip: Rect | null;
}

export const SHOWN: LayerState = { visible: true, alpha: 1, dx: 0, dy: 0, scale: 1, clip: null };
export const HIDDEN: LayerState = { ...SHOWN, visible: false, alpha: 0 };

/** Draws `draw()` with the layer's alpha, offset, scale and clip applied. */
export function drawLayer(ctx: DrawContext, state: LayerState, width: number, height: number, draw: () => void): void {
  if (!state.visible || state.alpha <= 0) return;
  ctx.save();
  if (state.clip) {
    ctx.beginPath();
    ctx.rect(state.clip.x, state.clip.y, state.clip.width, state.clip.height);
    ctx.clip();
  }
  ctx.globalAlpha *= Math.min(1, state.alpha);
  ctx.translate(state.dx, state.dy);
  if (state.scale !== 1) {
    ctx.translate(width / 2, height / 2);
    ctx.scale(state.scale, state.scale);
    ctx.translate(-width / 2, -height / 2);
  }
  draw();
  ctx.restore();
}
